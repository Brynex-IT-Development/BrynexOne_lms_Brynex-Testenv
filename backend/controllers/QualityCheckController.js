import QualityCheck, {
  QC_ALLOWED_TASK_STATUSES,
  QC_CHECKLIST_TEMPLATES,
  getChecklistTemplateFor,
  resolveQcBrand,
} from '../model/QualityCheck.js';
import User from '../model/User.js';
import Admin from '../model/Admin.js';
import Branch from '../model/Branch.js';
import {
  DEFAULT_PRE_CHECK_OFFSET_DAYS,
  addDaysToYMD,
  buildItemKey,
  extractYMD,
  fetchExternalQcBookings,
  getTodayIST,
  isValidYMD,
} from '../services/qualityCheckService.js';

const FULL_ACCESS_ROLES = new Set([
  'super_admin',
  'admin',
  'hr_admin',
  'process_control_manager',
  'office_admin',
]);

/**
 * Resolves logged-in user/admin metadata, default store locCode, and store brand from req.admin (JWT).
 */
const resolveRequestUserContext = async (req) => {
  const tokenUser = req.admin || {};
  const userId = tokenUser.userId ? String(tokenUser.userId) : '';
  const empID = tokenUser.empID ? String(tokenUser.empID) : '';
  const role = tokenUser.role ? String(tokenUser.role) : '';

  const context = {
    userId,
    empID,
    name: '',
    designation: role || '',
    workingBranch: '',
    locCode: '',
    brand: 'suitor_guy',
    isAdmin: FULL_ACCESS_ROLES.has(role) || Boolean(tokenUser.isSystem),
  };

  try {
    if (userId && userId !== '000000000000000000000000') {
      const userDoc = await User.findById(userId)
        .select('username empID designation workingBranch locCode')
        .lean();

      if (userDoc) {
        context.empID = userDoc.empID || context.empID;
        context.name = userDoc.username || '';
        context.designation = userDoc.designation || context.designation;
        context.workingBranch = userDoc.workingBranch || '';

        let resolvedLoc = '';
        if (Array.isArray(userDoc.locCode) && userDoc.locCode.length > 0) {
          resolvedLoc = String(userDoc.locCode[0] || '').trim();
        } else if (userDoc.locCode !== undefined && userDoc.locCode !== null) {
          resolvedLoc = String(userDoc.locCode).trim();
        }

        if ((!resolvedLoc || resolvedLoc === '1') && userDoc.workingBranch) {
          const escaped = String(userDoc.workingBranch)
            .trim()
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const branch = await Branch.findOne({
            workingBranch: { $regex: `^${escaped}$`, $options: 'i' },
          })
            .select('locCode workingBranch')
            .lean();
          if (branch?.locCode) resolvedLoc = String(branch.locCode).trim();
        }

        context.locCode = resolvedLoc;
        context.brand = resolveQcBrand({
          locCode: resolvedLoc,
          workingBranch: userDoc.workingBranch,
        });
        return context;
      }

      const adminDoc = await Admin.findById(userId)
        .populate('branches', 'locCode workingBranch')
        .select('name EmpId role branches')
        .lean();

      if (adminDoc) {
        context.empID = adminDoc.EmpId || context.empID;
        context.name = adminDoc.name || '';
        context.designation = adminDoc.role || context.designation;
        context.isAdmin = FULL_ACCESS_ROLES.has(adminDoc.role);
        if (Array.isArray(adminDoc.branches) && adminDoc.branches.length > 0) {
          context.locCode = String(adminDoc.branches[0]?.locCode || '').trim();
          context.workingBranch = adminDoc.branches[0]?.workingBranch || '';
          context.brand = resolveQcBrand({
            locCode: context.locCode,
            workingBranch: context.workingBranch,
          });
        }
      }
    }
  } catch (err) {
    console.warn('⚠️ [QC Controller] Could not resolve user context:', err.message);
  }

  return context;
};

/**
 * Resolves brand for a request using explicit brand param, locCode, locName, or Branch DB lookup.
 */
const resolveStoreBrandForRequest = async ({ explicitBrand, locCode, locName, fallbackWorkingBranch }) => {
  if (explicitBrand) {
    return resolveQcBrand({ brand: explicitBrand });
  }
  let branchName = locName || '';
  if (!branchName && locCode) {
    const branch = await Branch.findOne({ locCode: String(locCode).trim() })
      .select('workingBranch')
      .lean();
    if (branch?.workingBranch) branchName = branch.workingBranch;
  }
  return resolveQcBrand({
    locCode,
    locName: branchName || fallbackWorkingBranch,
  });
};

/**
 * Formats a task template list into both flat tasks and grouped sections (useful for Zorucci UI).
 */
const formatTemplatePayload = (brand, checkType) => {
  const tplTasks = getChecklistTemplateFor(brand, checkType);
  const tasks = tplTasks.map((t) => ({
    key: t.key,
    label: t.label,
    section: t.section || '',
    status: 'unchecked',
  }));

  const sectionMap = new Map();
  for (const task of tasks) {
    const secName = task.section || 'Checklist';
    if (!sectionMap.has(secName)) sectionMap.set(secName, []);
    sectionMap.get(secName).push(task);
  }
  const sections = [...sectionMap.entries()].map(([title, secTasks]) => ({
    title,
    tasks: secTasks,
  }));

  return {
    brand,
    brandLabel: QC_CHECKLIST_TEMPLATES[brand].brandLabel,
    checkType,
    qcStage: checkType === 'pre_check' ? 'Pre Check' : 'Post Check',
    displayMetadataFields: QC_CHECKLIST_TEMPLATES[brand].displayMetadataFields,
    totalTasks: tasks.length,
    allowedStatuses: QC_ALLOWED_TASK_STATUSES,
    tasks,
    sections,
  };
};

/**
 * Normalizes a single task status to 'pass' | 'fail' | 'unchecked'.
 */
const normalizeTaskStatus = (rawStatus) => {
  if (rawStatus === true) return 'pass';
  if (rawStatus === false) return 'fail';
  if (rawStatus === null || rawStatus === undefined) return 'unchecked';

  const val = String(rawStatus).trim().toLowerCase();
  if (['pass', 'passed', 'yes', 'checked', 'done', 'ok', 'true'].includes(val)) {
    return 'pass';
  }
  if (['fail', 'failed', 'no', 'issue', 'rejected', 'false'].includes(val)) {
    return 'fail';
  }
  return 'unchecked';
};

/**
 * Normalizes submitted checklist tasks against the exact brand + checkType template.
 * - Suitor Guy Pre Check: 12 items
 * - Suitor Guy Post Check: 10 items
 * - Zorucci Pre & Post Check: 10 items (Quality checks + Condition checks)
 * Unchecked or omitted tasks default safely to 'unchecked'.
 */
const normalizeChecklistTasks = (incomingTasks = [], brand = 'suitor_guy', checkType = 'post_check') => {
  const template = getChecklistTemplateFor(brand, checkType);
  const byKey = new Map();
  const byLabel = new Map();

  if (Array.isArray(incomingTasks)) {
    for (const item of incomingTasks) {
      if (!item || typeof item !== 'object') continue;
      if (item.key) byKey.set(String(item.key).trim().toLowerCase(), item);
      if (item.label) byLabel.set(String(item.label).trim().toLowerCase(), item);
    }
  }

  const normalized = template.map((tpl) => {
    const matched =
      byKey.get(tpl.key.toLowerCase()) || byLabel.get(tpl.label.toLowerCase());
    return {
      key: tpl.key,
      label: tpl.label,
      section: tpl.section || '',
      status: matched ? normalizeTaskStatus(matched.status) : 'unchecked',
    };
  });

  let passedCount = 0;
  let failedCount = 0;
  let uncheckedCount = 0;

  for (const task of normalized) {
    if (task.status === 'pass') passedCount += 1;
    else if (task.status === 'fail') failedCount += 1;
    else uncheckedCount += 1;
  }

  const completedTasksCount = passedCount + failedCount;
  const totalTasksCount = normalized.length;
  let overallStatus = 'partial';
  if (failedCount > 0) overallStatus = 'failed';
  else if (passedCount === totalTasksCount) overallStatus = 'passed';

  return {
    tasks: normalized,
    passedCount,
    failedCount,
    uncheckedCount,
    completedTasksCount,
    totalTasksCount,
    overallStatus,
  };
};

const formatSubmissionPayload = (doc) => ({
  id: doc._id,
  brand: doc.brand || resolveQcBrand({ locCode: doc.locCode, locName: doc.locName }),
  itemKey: doc.itemKey,
  tasks: doc.tasks,
  qcRemarks: doc.qcRemarks,
  passedCount: doc.passedCount,
  failedCount: doc.failedCount,
  uncheckedCount: doc.uncheckedCount,
  completedTasksCount: doc.completedTasksCount,
  totalTasksCount: doc.totalTasksCount,
  overallStatus: doc.overallStatus,
  inspectedBy: doc.inspectedBy,
  submittedAt: doc.submittedAt,
  updatedAt: doc.updatedAt,
});

/**
 * Groups raw MongoDB QualityCheck documents into booking-level cards
 * matching the exact same structure returned by GET /api/qc/list.
 */
const groupSubmissionsIntoBookings = (docs) => {
  const map = new Map();

  for (const doc of docs) {
    const key = `${doc.invoiceNo}::${doc.checkType}`;
    let booking = map.get(key);
    if (!booking) {
      const resolvedBrand =
        doc.brand || resolveQcBrand({ locCode: doc.locCode, locName: doc.locName });
      const checkLabel = doc.checkType === 'post_check' ? 'Post Check' : 'Pre Check';
      booking = {
        invoiceNo: doc.invoiceNo,
        brand: resolvedBrand,
        brandLabel: resolvedBrand === 'zorucci' ? 'Zorucci' : 'Suitor Guy',
        checkType: doc.checkType,
        checkLabel,
        qcStage: checkLabel,
        qcDate: doc.qcDate,
        locCode: doc.locCode,
        locName: doc.locName,
        customerName: doc.customerName,
        phoneNo: doc.phoneNo,
        bookingStatus: doc.checkType === 'post_check' ? 'Returned' : 'Booked',
        bookingDate: doc.bookingDate,
        deliveryDate: doc.deliveryDate,
        rentOutDate: doc.rentOutDate,
        expectedReturn: doc.expectedReturn,
        returnedDate: doc.returnedDate,
        displayRentOutDate:
          doc.checkType === 'pre_check'
            ? doc.deliveryDate || doc.rentOutDate
            : doc.rentOutDate || doc.deliveryDate,
        bookingBy: doc.bookingBy,
        returnBy: doc.returnBy,
        measurementPage: doc.measurementPage,
        remarks: doc.bookingRemarks,
        totalBookingItems: doc.totalBookingItems || 1,
        items: [],
        lastSubmittedAt: doc.submittedAt,
      };
      map.set(key, booking);
    }

    if ((doc.totalBookingItems || 1) > booking.totalBookingItems) {
      booking.totalBookingItems = doc.totalBookingItems;
    }
    if (
      doc.submittedAt &&
      (!booking.lastSubmittedAt || new Date(doc.submittedAt) > new Date(booking.lastSubmittedAt))
    ) {
      booking.lastSubmittedAt = doc.submittedAt;
    }

    booking.items.push({
      itemKey: doc.itemKey,
      bookingItemId: doc.bookingItemId,
      itemIndex: doc.itemIndex,
      itemCode: doc.itemCode,
      productName: doc.productName,
      category: doc.category,
      subCategory: doc.subCategory,
      color: doc.color || '',
      size: doc.size,
      quantity: doc.itemQuantity || 1,
      measurementPage: doc.measurementPage,
      remarks: doc.bookingRemarks,
      isSubmitted: true,
      submission: formatSubmissionPayload(doc),
    });
  }

  const bookings = [];
  for (const booking of map.values()) {
    booking.items.sort((a, b) => (a.itemIndex || 0) - (b.itemIndex || 0));
    const submittedItemsCount = booking.items.length;
    const totalItems = Math.max(booking.totalBookingItems, submittedItemsCount);
    const failedItemsCount = booking.items.filter(
      (i) => i.submission?.overallStatus === 'failed'
    ).length;

    bookings.push({
      ...booking,
      totalItems,
      submittedItemsCount,
      pendingItemsCount: Math.max(0, totalItems - submittedItemsCount),
      failedItemsCount,
      isCompleted: submittedItemsCount >= totalItems,
    });
  }

  bookings.sort((a, b) => {
    const ta = a.lastSubmittedAt ? new Date(a.lastSubmittedAt).getTime() : 0;
    const tb = b.lastSubmittedAt ? new Date(b.lastSubmittedAt).getTime() : 0;
    return tb - ta;
  });

  return bookings;
};

const matchesSearch = (booking, term) => {
  if (!term) return true;
  const q = term.toLowerCase();
  if ((booking.customerName || '').toLowerCase().includes(q)) return true;
  if ((booking.invoiceNo || '').toLowerCase().includes(q)) return true;
  if ((booking.phoneNo || '').toLowerCase().includes(q)) return true;
  return (booking.items || []).some(
    (item) =>
      (item.productName || '').toLowerCase().includes(q) ||
      (item.itemCode || '').toLowerCase().includes(q) ||
      (item.color || '').toLowerCase().includes(q)
  );
};

/**
 * GET /api/qc/checklist-template
 * Returns brand- and stage-specific QC checklists:
 * - Suitor Guy: Pre Check (12 items) & Post Check (10 items)
 * - Zorucci: Pre Check & Post Check (same 10 items in 2 sections: Quality checks & Condition checks)
 * Optional query params: ?brand=suitor_guy|zorucci&checkType=pre_check|post_check&locCode=702
 */
export const getChecklistTemplate = async (req, res) => {
  try {
    const userCtx = await resolveRequestUserContext(req);
    const requestedBrand = req.query.brand ? String(req.query.brand).trim() : '';
    const requestedLocCode = req.query.locCode ? String(req.query.locCode).trim() : userCtx.locCode;
    const requestedCheckType = req.query.checkType
      ? String(req.query.checkType).trim().toLowerCase()
      : '';

    const brand = await resolveStoreBrandForRequest({
      explicitBrand: requestedBrand,
      locCode: requestedLocCode,
      fallbackWorkingBranch: userCtx.workingBranch,
    });

    // If a specific checkType is requested, return that template directly at top level
    if (requestedCheckType === 'pre_check' || requestedCheckType === 'post_check') {
      return res.status(200).json({
        success: true,
        ...formatTemplatePayload(brand, requestedCheckType),
      });
    }

    // Otherwise return both stages for the resolved brand + full templates map for both brands
    return res.status(200).json({
      success: true,
      brand,
      brandLabel: QC_CHECKLIST_TEMPLATES[brand].brandLabel,
      displayMetadataFields: QC_CHECKLIST_TEMPLATES[brand].displayMetadataFields,
      allowedStatuses: QC_ALLOWED_TASK_STATUSES,
      preCheck: formatTemplatePayload(brand, 'pre_check'),
      postCheck: formatTemplatePayload(brand, 'post_check'),
      templates: {
        suitor_guy: {
          pre_check: formatTemplatePayload('suitor_guy', 'pre_check'),
          post_check: formatTemplatePayload('suitor_guy', 'post_check'),
        },
        zorucci: {
          pre_check: formatTemplatePayload('zorucci', 'pre_check'),
          post_check: formatTemplatePayload('zorucci', 'post_check'),
        },
      },
    });
  } catch (error) {
    console.error('❌ [QC Controller] Error in getChecklistTemplate:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to load checklist template',
      error: error.message,
    });
  }
};

/**
 * GET /api/qc/list
 * Fetches Pre Check (deliveryDate = date + 3 days) and Post Check (returnedDate = date)
 * from external Rootments POS APIs, merges with saved submissions in MongoDB, and splits
 * into `pending` (not all items submitted yet) and `completed` (all items submitted).
 */
export const getQualityCheckList = async (req, res) => {
  try {
    const userCtx = await resolveRequestUserContext(req);
    const rawDate = req.query.date ? String(req.query.date).trim() : getTodayIST();

    if (!isValidYMD(rawDate)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid date format. Expected YYYY-MM-DD (e.g. 2026-12-11).',
      });
    }

    const locCode = String(req.query.locCode || userCtx.locCode || '').trim();
    if (!locCode) {
      return res.status(400).json({
        success: false,
        message: 'locCode is required (not provided in query and not assigned to user profile).',
      });
    }

    const brand = await resolveStoreBrandForRequest({
      explicitBrand: req.query.brand ? String(req.query.brand).trim() : '',
      locCode,
      fallbackWorkingBranch: userCtx.workingBranch,
    });

    const checkTypeFilter = String(req.query.checkType || 'all').trim().toLowerCase();
    const search = String(req.query.search || '').trim();
    const useMock = String(req.query.mock || '').trim().toLowerCase() === 'true';

    // 1. Fetch external Pre Check (date + 3 days) & Post Check (same day) bookings
    const external = await fetchExternalQcBookings({
      date: rawDate,
      locCode,
      brand,
      preCheckOffsetDays: DEFAULT_PRE_CHECK_OFFSET_DAYS,
      useMock,
    });

    const externalBookings = [
      ...external.preCheckBookings,
      ...external.postCheckBookings,
    ];

    // 2. Fetch existing QC submissions from MongoDB for these invoices + this qcDate
    const invoiceNos = [...new Set(externalBookings.map((b) => b.invoiceNo))];
    const mongoQuery =
      invoiceNos.length > 0
        ? {
            $or: [
              { invoiceNo: { $in: invoiceNos } },
              { locCode, qcDate: rawDate },
            ],
          }
        : { locCode, qcDate: rawDate };

    const savedDocs = await QualityCheck.find(mongoQuery).lean();

    // Index saved submissions by `${invoiceNo}::${checkType}` -> Map(itemKey -> doc)
    const savedByBooking = new Map();
    for (const doc of savedDocs) {
      const bKey = `${doc.invoiceNo}::${doc.checkType}`;
      if (!savedByBooking.has(bKey)) savedByBooking.set(bKey, new Map());
      savedByBooking.get(bKey).set(doc.itemKey, doc);
    }

    // 3. Merge external bookings with MongoDB submissions
    const seenBookingKeys = new Set();
    const mergedBookings = [];

    for (const booking of externalBookings) {
      const bKey = `${booking.invoiceNo}::${booking.checkType}`;
      seenBookingKeys.add(bKey);
      const itemMap = savedByBooking.get(bKey) || new Map();

      let submittedItemsCount = 0;
      let failedItemsCount = 0;
      let lastSubmittedAt = null;

      const mergedItems = booking.items.map((item) => {
        let matchedDoc = itemMap.get(item.itemKey);
        if (!matchedDoc && item.itemCode) {
          matchedDoc = itemMap.get(`${item.itemCode}#${item.itemIndex}`);
        }

        if (matchedDoc) {
          submittedItemsCount += 1;
          if (matchedDoc.overallStatus === 'failed') failedItemsCount += 1;
          if (
            matchedDoc.submittedAt &&
            (!lastSubmittedAt ||
              new Date(matchedDoc.submittedAt) > new Date(lastSubmittedAt))
          ) {
            lastSubmittedAt = matchedDoc.submittedAt;
          }
          return {
            ...item,
            isSubmitted: true,
            submission: formatSubmissionPayload(matchedDoc),
          };
        }

        return {
          ...item,
          isSubmitted: false,
          submission: null,
        };
      });

      const totalItems = mergedItems.length;
      const isCompleted = totalItems > 0 && submittedItemsCount >= totalItems;

      mergedBookings.push({
        ...booking,
        items: mergedItems,
        totalItems,
        submittedItemsCount,
        pendingItemsCount: Math.max(0, totalItems - submittedItemsCount),
        failedItemsCount,
        isCompleted,
        lastSubmittedAt,
      });
    }

    // 4. Include any MongoDB-saved bookings for this date/locCode that were not returned by POS
    const dbOnlyDocs = savedDocs.filter(
      (doc) =>
        doc.qcDate === rawDate &&
        doc.locCode === locCode &&
        !seenBookingKeys.has(`${doc.invoiceNo}::${doc.checkType}`)
    );
    if (dbOnlyDocs.length > 0) {
      const dbOnlyBookings = groupSubmissionsIntoBookings(dbOnlyDocs);
      mergedBookings.push(...dbOnlyBookings);
    }

    // 5. Apply optional filters
    const filteredBookings = mergedBookings.filter((b) => {
      if (
        (checkTypeFilter === 'pre_check' || checkTypeFilter === 'post_check') &&
        b.checkType !== checkTypeFilter
      ) {
        return false;
      }
      return matchesSearch(b, search);
    });

    const pending = filteredBookings.filter((b) => !b.isCompleted);
    const completed = filteredBookings.filter((b) => b.isCompleted);

    return res.status(200).json({
      success: true,
      date: rawDate,
      preCheckDeliveryDate: external.preCheckDate,
      postCheckReturnDate: external.postCheckDate,
      locCode,
      brand,
      brandLabel: QC_CHECKLIST_TEMPLATES[brand].brandLabel,
      displayMetadataFields: QC_CHECKLIST_TEMPLATES[brand].displayMetadataFields,
      checklistTemplates: {
        pre_check: formatTemplatePayload(brand, 'pre_check'),
        post_check: formatTemplatePayload(brand, 'post_check'),
      },
      sourceMode: external.sourceMode,
      upstreamErrors: external.upstreamErrors,
      counts: {
        all: filteredBookings.length,
        pending: pending.length,
        completed: completed.length,
        preCheck: filteredBookings.filter((b) => b.checkType === 'pre_check').length,
        postCheck: filteredBookings.filter((b) => b.checkType === 'post_check').length,
      },
      pending,
      completed,
    });
  } catch (error) {
    console.error('❌ [QC Controller] Error in getQualityCheckList:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch quality check list',
      error: error.message,
    });
  }
};

/**
 * POST /api/qc/submit
 * Saves (or updates) one item's brand- & stage-specific QC checklist & remarks into MongoDB.
 * - Suitor Guy Pre Check: 12 items
 * - Suitor Guy Post Check: 10 items
 * - Zorucci Pre & Post Check: 10 items (Quality checks + Condition checks)
 * Unchecked tasks and failed tasks are both allowed on submit.
 */
export const submitQualityCheck = async (req, res) => {
  try {
    const userCtx = await resolveRequestUserContext(req);
    const body = req.body || {};

    const invoiceNo = String(body.invoiceNo || '').trim();
    const checkType = String(body.checkType || '').trim().toLowerCase();

    if (!invoiceNo) {
      return res.status(400).json({
        success: false,
        message: 'invoiceNo is required.',
      });
    }

    if (!['pre_check', 'post_check'].includes(checkType)) {
      return res.status(400).json({
        success: false,
        message: "checkType must be either 'pre_check' or 'post_check'.",
      });
    }

    const locCode = String(body.locCode || userCtx.locCode || '').trim();
    if (!locCode) {
      return res.status(400).json({
        success: false,
        message: 'locCode is required (not provided in body and not assigned to user profile).',
      });
    }

    const locName = String(body.locName || '').trim();
    const brand = await resolveStoreBrandForRequest({
      explicitBrand: body.brand ? String(body.brand).trim() : '',
      locCode,
      locName,
      fallbackWorkingBranch: userCtx.workingBranch,
    });

    // Resolve qcDate: explicit qcDate > derived from deliveryDate/returnedDate > today IST
    let qcDate = String(body.qcDate || '').trim();
    if (!isValidYMD(qcDate)) {
      if (checkType === 'pre_check') {
        const deliveryYmd = extractYMD(body.deliveryDate);
        qcDate = deliveryYmd
          ? addDaysToYMD(deliveryYmd, -DEFAULT_PRE_CHECK_OFFSET_DAYS)
          : getTodayIST();
      } else {
        const returnedYmd = extractYMD(body.returnedDate);
        qcDate = returnedYmd || getTodayIST();
      }
    }

    const bookingItemId = String(body.bookingItemId || '').trim();
    const itemCode = String(body.itemCode || '').trim();
    const itemIndex = Number.isFinite(Number(body.itemIndex))
      ? Math.max(0, Number(body.itemIndex))
      : 0;
    const itemKey =
      String(body.itemKey || '').trim() ||
      buildItemKey({ bookingItemId, itemCode, itemIndex });

    const totalBookingItems = Math.max(
      1,
      Number(body.totalBookingItems || body.totalItems || body.quantity || 1) || 1
    );

    const normalizedChecklist = normalizeChecklistTasks(body.tasks, brand, checkType);
    const qcRemarks = String(body.qcRemarks ?? body.inspectorRemarks ?? '').trim();

    const updatePayload = {
      invoiceNo,
      brand,
      checkType,
      itemKey,
      bookingItemId,
      itemIndex,
      qcDate,
      locCode,
      locName,
      customerName: String(body.customerName || '').trim(),
      phoneNo: String(body.phoneNo || '').trim(),
      bookingDate: String(body.bookingDate || '').trim(),
      deliveryDate: String(body.deliveryDate || '').trim(),
      rentOutDate: String(body.rentOutDate || '').trim(),
      expectedReturn: String(body.expectedReturn || '').trim(),
      returnedDate: String(body.returnedDate || '').trim(),
      bookingBy: String(body.bookingBy || '').trim(),
      returnBy: String(body.returnBy || '').trim(),
      totalBookingItems,
      itemCode,
      productName: String(body.productName || '').trim(),
      category: String(body.category || '').trim(),
      subCategory: String(body.subCategory || '').trim(),
      color: String(body.color || body.colour || '').trim(),
      size: String(body.size || '').trim(),
      itemQuantity: Math.max(1, Number(body.itemQuantity || 1) || 1),
      measurementPage: String(body.measurementPage || body.measurement || '').trim(),
      bookingRemarks: String(body.bookingRemarks || body.remarks || '').trim(),
      ...normalizedChecklist,
      qcRemarks,
      inspectedBy: {
        userId: userCtx.userId,
        empID: userCtx.empID,
        name: userCtx.name || String(body.inspectedByName || '').trim(),
        designation: userCtx.designation,
      },
      submittedAt: new Date(),
    };

    const savedDoc = await QualityCheck.findOneAndUpdate(
      { invoiceNo, checkType, itemKey },
      { $set: updatePayload },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ).lean();

    // Calculate booking-level completion progress
    const submittedItemsCount = await QualityCheck.countDocuments({
      invoiceNo,
      checkType,
    });
    const isBookingCompleted = submittedItemsCount >= totalBookingItems;

    return res.status(200).json({
      success: true,
      message: 'Quality check submitted successfully',
      data: savedDoc,
      bookingProgress: {
        invoiceNo,
        brand,
        checkType,
        submittedItemsCount,
        totalBookingItems,
        pendingItemsCount: Math.max(0, totalBookingItems - submittedItemsCount),
        isBookingCompleted,
      },
    });
  } catch (error) {
    console.error('❌ [QC Controller] Error in submitQualityCheck:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to submit quality check',
      error: error.message,
    });
  }
};

/**
 * GET /api/qc/completed
 * Pure MongoDB endpoint returning saved QC submissions grouped by booking
 * (powers the Completed Inspection section and QC Reports across date ranges).
 */
export const getCompletedQualityChecks = async (req, res) => {
  try {
    const userCtx = await resolveRequestUserContext(req);

    const date = req.query.date ? String(req.query.date).trim() : '';
    const fromDate = req.query.fromDate ? String(req.query.fromDate).trim() : '';
    const toDate = req.query.toDate ? String(req.query.toDate).trim() : '';
    const requestedLocCode = req.query.locCode ? String(req.query.locCode).trim() : '';
    const requestedBrand = req.query.brand ? String(req.query.brand).trim().toLowerCase() : 'all';
    const checkType = String(req.query.checkType || 'all').trim().toLowerCase();
    const overallStatus = String(req.query.overallStatus || 'all').trim().toLowerCase();
    const search = String(req.query.search || '').trim();

    const query = {};

    // Store scoping: admins can pass locCode=all or omit to view all stores
    if (requestedLocCode && requestedLocCode.toLowerCase() !== 'all') {
      query.locCode = requestedLocCode;
    } else if (!requestedLocCode && !userCtx.isAdmin && userCtx.locCode) {
      query.locCode = userCtx.locCode;
    }

    // Optional brand filter ('suitor_guy' | 'zorucci')
    if (requestedBrand && requestedBrand !== 'all') {
      query.brand = resolveQcBrand({ brand: requestedBrand });
    }

    // Date scoping on qcDate (YYYY-MM-DD lexicographical range works cleanly)
    if (date) {
      if (!isValidYMD(date)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid date format. Expected YYYY-MM-DD.',
        });
      }
      query.qcDate = date;
    } else if (fromDate || toDate) {
      if (fromDate && !isValidYMD(fromDate)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid fromDate format. Expected YYYY-MM-DD.',
        });
      }
      if (toDate && !isValidYMD(toDate)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid toDate format. Expected YYYY-MM-DD.',
        });
      }
      query.qcDate = {};
      if (fromDate) query.qcDate.$gte = fromDate;
      if (toDate) query.qcDate.$lte = toDate;
    } else {
      query.qcDate = getTodayIST();
    }

    if (checkType === 'pre_check' || checkType === 'post_check') {
      query.checkType = checkType;
    }

    if (['passed', 'failed', 'partial'].includes(overallStatus)) {
      query.overallStatus = overallStatus;
    }

    const docs = await QualityCheck.find(query).sort({ submittedAt: -1 }).lean();
    const allBookings = groupSubmissionsIntoBookings(docs);
    const filteredBookings = allBookings.filter((b) => matchesSearch(b, search));

    // Only keep submissions belonging to matched bookings when search is active
    const matchedKeys = new Set(
      filteredBookings.map((b) => `${b.invoiceNo}::${b.checkType}`)
    );
    const filteredSubmissions = search
      ? docs.filter((d) => matchedKeys.has(`${d.invoiceNo}::${d.checkType}`))
      : docs;

    return res.status(200).json({
      success: true,
      filters: {
        date: date || null,
        fromDate: fromDate || null,
        toDate: toDate || null,
        locCode: query.locCode || 'all',
        brand: query.brand || 'all',
        checkType,
        overallStatus,
        search,
      },
      summary: {
        totalBookings: filteredBookings.length,
        fullyCompletedBookings: filteredBookings.filter((b) => b.isCompleted).length,
        totalSubmittedItems: filteredSubmissions.length,
        preCheckBookings: filteredBookings.filter((b) => b.checkType === 'pre_check').length,
        postCheckBookings: filteredBookings.filter((b) => b.checkType === 'post_check').length,
        suitorGuyBookings: filteredBookings.filter((b) => b.brand === 'suitor_guy').length,
        zorucciBookings: filteredBookings.filter((b) => b.brand === 'zorucci').length,
        passedItems: filteredSubmissions.filter((d) => d.overallStatus === 'passed').length,
        failedItems: filteredSubmissions.filter((d) => d.overallStatus === 'failed').length,
        partialItems: filteredSubmissions.filter((d) => d.overallStatus === 'partial').length,
      },
      bookings: filteredBookings,
      submissions: filteredSubmissions,
    });
  } catch (error) {
    console.error('❌ [QC Controller] Error in getCompletedQualityChecks:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch completed quality checks',
      error: error.message,
    });
  }
};

/**
 * GET /api/qc/booking/:invoiceNo
 * Fetches all saved QC submissions for a specific invoice (optional ?checkType=pre_check|post_check).
 */
export const getQualityCheckByInvoice = async (req, res) => {
  try {
    const invoiceNo = String(req.params.invoiceNo || '').trim();
    if (!invoiceNo) {
      return res.status(400).json({
        success: false,
        message: 'invoiceNo parameter is required.',
      });
    }

    const query = { invoiceNo };
    const checkType = String(req.query.checkType || '').trim().toLowerCase();
    if (checkType === 'pre_check' || checkType === 'post_check') {
      query.checkType = checkType;
    }

    const docs = await QualityCheck.find(query)
      .sort({ checkType: 1, itemIndex: 1, submittedAt: -1 })
      .lean();

    const bookings = groupSubmissionsIntoBookings(docs);

    return res.status(200).json({
      success: true,
      invoiceNo,
      totalSubmittedItems: docs.length,
      bookings,
      submissions: docs,
    });
  } catch (error) {
    console.error('❌ [QC Controller] Error in getQualityCheckByInvoice:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch booking quality check details',
      error: error.message,
    });
  }
};
