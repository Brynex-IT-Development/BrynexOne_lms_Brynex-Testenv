import mongoose from 'mongoose';
import { extractStoreBrand } from '../lib/storeCanonical.js';

export const QC_BRANDS = ['suitor_guy', 'zorucci'];
export const QC_ALLOWED_TASK_STATUSES = ['pass', 'fail', 'unchecked'];

// Known Zorucci store location codes
const ZORUCCI_LOC_CODES = new Set(['144', '100', '133', '122']);

/**
 * 1A. Suitor Guy — Pre Check (12 items)
 */
export const SUITOR_GUY_PRE_CHECK_TASKS = [
  { key: 'collect_from_display', label: 'Collect product from display before 2 days', section: '' },
  { key: 'bill_and_product', label: 'Bill number and product name', section: '' },
  { key: 'detailed_costume_damage_check', label: 'Detailed costume check for any damage', section: '' },
  { key: 'alteration', label: 'Alteration', section: '' },
  { key: 'pants_zip', label: 'Pants zip', section: '' },
  { key: 'button_check', label: 'Button check', section: '' },
  { key: 'stain_removal', label: 'Stain removal', section: '' },
  { key: 'brushing', label: 'Brushing', section: '' },
  { key: 'thread_trimming', label: 'Thread trimming', section: '' },
  { key: 'lint_roll', label: 'Lint roll', section: '' },
  { key: 'proper_steaming', label: 'Proper steaming', section: '' },
  { key: 'checked_by_and_date', label: 'Checked by and date', section: '' },
];

/**
 * 1B. Suitor Guy — Post Check (10 items)
 */
export const SUITOR_GUY_POST_CHECK_TASKS = [
  { key: 'bill_and_product', label: 'Bill number and product name', section: '' },
  { key: 'damage_check', label: 'Damage check', section: '' },
  { key: 'missing_parts', label: 'Missing parts', section: '' },
  { key: 'alteration_replacement', label: 'Alteration replacement', section: '' },
  { key: 'stain_removal', label: 'Stain removal', section: '' },
  { key: 'brushing', label: 'Brushing', section: '' },
  { key: 'lint_roll', label: 'Lint roll', section: '' },
  { key: 'thread_trimming', label: 'Thread trimming', section: '' },
  { key: 'proper_steaming', label: 'Proper steaming', section: '' },
  { key: 'any_remarks', label: 'Any remarks', section: '' },
];

/**
 * 2. Zorucci — Pre Check & Post Check (same 10 items across both stages, grouped in 2 sections)
 */
export const ZORUCCI_CHECK_TASKS = [
  // Quality checks
  { key: 'fabric_condition', label: 'Fabric condition', section: 'Quality checks' },
  { key: 'stitching', label: 'Stitching', section: 'Quality checks' },
  { key: 'embellishments_work', label: 'Embellishments / work', section: 'Quality checks' },
  { key: 'zips_hooks', label: 'Zips / hooks', section: 'Quality checks' },
  // Condition checks
  { key: 'stains', label: 'Stains', section: 'Condition checks' },
  { key: 'odor', label: 'Odor', section: 'Condition checks' },
  { key: 'tears_damage', label: 'Tears / damage', section: 'Condition checks' },
  { key: 'missing_parts', label: 'Missing parts', section: 'Condition checks' },
  { key: 'cleaning_required', label: 'Cleaning required', section: 'Condition checks' },
  { key: 'ready_for_rent', label: 'Ready for rent', section: 'Condition checks' },
];

export const QC_CHECKLIST_TEMPLATES = {
  suitor_guy: {
    brand: 'suitor_guy',
    brandLabel: 'Suitor Guy',
    displayMetadataFields: ['category', 'subCategory', 'measurementPage', 'remarks'],
    pre_check: SUITOR_GUY_PRE_CHECK_TASKS,
    post_check: SUITOR_GUY_POST_CHECK_TASKS,
  },
  zorucci: {
    brand: 'zorucci',
    brandLabel: 'Zorucci',
    displayMetadataFields: ['category', 'color', 'displayRentOutDate', 'qcStage'],
    pre_check: ZORUCCI_CHECK_TASKS,
    post_check: ZORUCCI_CHECK_TASKS,
  },
};

// Backwards-compatible default alias
export const QC_CHECKLIST_TEMPLATE = SUITOR_GUY_POST_CHECK_TASKS;

/**
 * Resolves QC brand ('suitor_guy' | 'zorucci') from explicit brand input, locCode, or store name.
 */
export const resolveQcBrand = ({ brand, locCode, locName, workingBranch } = {}) => {
  const rawBrand = String(brand || '').trim().toLowerCase();
  if (rawBrand) {
    if (['zorucci', 'z', 'zr'].includes(rawBrand) || /zor+uc+i/i.test(rawBrand)) {
      return 'zorucci';
    }
    if (['suitor_guy', 'suitorguy', 'suitor guy', 'sg', 'g', 'grooms'].includes(rawBrand)) {
      return 'suitor_guy';
    }
  }

  const code = String(locCode || '').trim();
  if (code && ZORUCCI_LOC_CODES.has(code)) {
    return 'zorucci';
  }

  const nameBrand = extractStoreBrand(locName || workingBranch || '');
  if (nameBrand === 'z') {
    return 'zorucci';
  }

  return 'suitor_guy';
};

/**
 * Returns the exact checklist task list for a given brand and checkType.
 */
export const getChecklistTemplateFor = (brand = 'suitor_guy', checkType = 'post_check') => {
  const normalizedBrand = resolveQcBrand({ brand });
  const normalizedCheckType = checkType === 'pre_check' ? 'pre_check' : 'post_check';
  return QC_CHECKLIST_TEMPLATES[normalizedBrand][normalizedCheckType];
};

const qcTaskSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    section: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: QC_ALLOWED_TASK_STATUSES,
      default: 'unchecked',
    },
  },
  { _id: false }
);

const qualityCheckSchema = new mongoose.Schema(
  {
    // Core booking, brand & check identity
    invoiceNo: { type: String, required: true, trim: true, index: true },
    brand: {
      type: String,
      enum: QC_BRANDS,
      default: 'suitor_guy',
      index: true,
    },
    checkType: {
      type: String,
      enum: ['pre_check', 'post_check'],
      required: true,
      index: true,
    },
    // Deterministic per-item key inside an invoice: bookingItemId || `${itemCode}#${itemIndex}`
    itemKey: { type: String, required: true, trim: true },
    bookingItemId: { type: String, default: '', trim: true },
    itemIndex: { type: Number, default: 0 },

    // The calendar date selected in the QC app (YYYY-MM-DD):
    // - pre_check: deliveryDate - 3 days
    // - post_check: returnedDate (same day)
    qcDate: { type: String, required: true, trim: true, index: true },

    // Store & customer snapshot from Rootments POS
    locCode: { type: String, required: true, trim: true, index: true },
    locName: { type: String, default: '', trim: true },
    customerName: { type: String, default: '', trim: true },
    phoneNo: { type: String, default: '', trim: true },

    // Booking lifecycle dates & staff
    bookingDate: { type: String, default: '' },
    deliveryDate: { type: String, default: '' },
    rentOutDate: { type: String, default: '' },
    expectedReturn: { type: String, default: '' },
    returnedDate: { type: String, default: '' },
    bookingBy: { type: String, default: '' },
    returnBy: { type: String, default: '' },
    totalBookingItems: { type: Number, default: 1, min: 1 },

    // Product / item snapshot from Rootments POS
    itemCode: { type: String, default: '', trim: true },
    productName: { type: String, default: '', trim: true },
    category: { type: String, default: '', trim: true },
    subCategory: { type: String, default: '', trim: true },
    color: { type: String, default: '', trim: true },
    size: { type: String, default: '', trim: true },
    itemQuantity: { type: Number, default: 1, min: 1 },
    measurementPage: { type: String, default: '', trim: true },
    bookingRemarks: { type: String, default: '', trim: true },

    // Brand- & stage-specific QC checklist (12 items SG Pre Check, 10 items SG Post Check, 10 items Zorucci Pre/Post Check)
    tasks: {
      type: [qcTaskSchema],
      default: () => [],
    },
    qcRemarks: { type: String, default: '', trim: true },

    // Computed summary counts
    passedCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
    uncheckedCount: { type: Number, default: 0 },
    completedTasksCount: { type: Number, default: 0 }, // passedCount + failedCount
    totalTasksCount: { type: Number, default: 10 },
    overallStatus: {
      type: String,
      enum: ['passed', 'failed', 'partial'],
      default: 'partial',
      index: true,
    },

    // Inspector metadata (resolved from JWT)
    inspectedBy: {
      userId: { type: String, default: '' },
      empID: { type: String, default: '' },
      name: { type: String, default: '' },
      designation: { type: String, default: '' },
    },
    submittedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
  }
);

// Guarantees idempotent upsert when QC submits/updates the same item in a booking
qualityCheckSchema.index(
  { invoiceNo: 1, checkType: 1, itemKey: 1 },
  { unique: true }
);
// Fast lookups by store + QC calendar date + checkType
qualityCheckSchema.index({ locCode: 1, qcDate: 1, checkType: 1 });
// Fast brand-filtered report queries
qualityCheckSchema.index({ brand: 1, qcDate: 1, checkType: 1 });
// Fast merge lookup when matching external POS invoices against MongoDB
qualityCheckSchema.index({ locCode: 1, invoiceNo: 1, checkType: 1 });
// Fast report sorting
qualityCheckSchema.index({ submittedAt: -1 });

const QualityCheck = mongoose.model('QualityCheck', qualityCheckSchema);
export default QualityCheck;
