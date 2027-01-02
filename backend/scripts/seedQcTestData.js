import dotenv from 'dotenv';
dotenv.config();

import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import connectMongoDB from '../db/database.js';
import User from '../model/User.js';
import Branch from '../model/Branch.js';
import QualityCheck, {
  SUITOR_GUY_PRE_CHECK_TASKS,
  SUITOR_GUY_POST_CHECK_TASKS,
  ZORUCCI_CHECK_TASKS,
} from '../model/QualityCheck.js';
import { addDaysToYMD, getTodayIST } from '../services/qualityCheckService.js';

const buildTasks = (template, statusByKey = {}) => {
  const tasks = template.map((t) => ({
    key: t.key,
    label: t.label,
    section: t.section || '',
    status: statusByKey[t.key] || 'unchecked',
  }));
  const passedCount = tasks.filter((t) => t.status === 'pass').length;
  const failedCount = tasks.filter((t) => t.status === 'fail').length;
  const uncheckedCount = tasks.filter((t) => t.status === 'unchecked').length;
  const completedTasksCount = passedCount + failedCount;
  const totalTasksCount = tasks.length;
  const overallStatus =
    failedCount > 0
      ? 'failed'
      : passedCount === totalTasksCount
        ? 'passed'
        : 'partial';
  return {
    tasks,
    passedCount,
    failedCount,
    uncheckedCount,
    completedTasksCount,
    totalTasksCount,
    overallStatus,
  };
};

const run = async () => {
  await connectMongoDB();

  const today = getTodayIST();
  const yesterday = addDaysToYMD(today, -1);
  const preCheckDate = addDaysToYMD(today, 3);
  const postRentOutDate = addDaysToYMD(today, -9);

  // 1. Seed 2 QC test logins (Suitor Guy & Zorucci) in User collection
  const sgBranch = await Branch.findOne({ locCode: '702' }).lean();
  const zBranch = await Branch.findOne({ locCode: '144' }).lean();
  const hashedPassword = await bcrypt.hash('password123', 10);

  const sgUser = await User.findOneAndUpdate(
    { empID: 'qc_sg_test' },
    {
      $set: {
        username: 'SG QC Tester',
        email: 'qc.sg.test@brynex.test',
        password: hashedPassword,
        phoneNumber: '9847000702',
        empID: 'qc_sg_test',
        designation: 'Quality Control',
        workingBranch: sgBranch?.workingBranch || 'G-Edappally',
        locCode: '702',
        source: 'app',
        registrationStatus: 'approved',
      },
    },
    { upsert: true, new: true }
  );

  const zUser = await User.findOneAndUpdate(
    { empID: 'qc_z_test' },
    {
      $set: {
        username: 'Zorucci QC Tester',
        email: 'qc.z.test@brynex.test',
        password: hashedPassword,
        phoneNumber: '9847000144',
        empID: 'qc_z_test',
        designation: 'Quality Control',
        workingBranch: zBranch?.workingBranch || 'Z-Edapally1',
        locCode: '144',
        source: 'app',
        registrationStatus: 'approved',
      },
    },
    { upsert: true, new: true }
  );

  const sgInspector = {
    userId: String(sgUser._id),
    empID: sgUser.empID,
    name: sgUser.username,
    designation: sgUser.designation,
  };

  const zInspector = {
    userId: String(zUser._id),
    empID: zUser.empID,
    name: zUser.username,
    designation: zUser.designation,
  };

  // 2. Seed realistic QualityCheck records for BOTH Suitor Guy (702) & Zorucci (144)
  // Aligned with mock invoice numbers for `today` so `GET /api/qc/list?date=<today>&mock=true`
  // immediately displays both Pending (including partial progress) and Completed sections!
  const sgPreInvoiceToday = `${preCheckDate.replace(/-/g, '')}0030001`; // 3-item mock bill -> submit 1 of 3 (partial in Pending)
  const sgPostInvoiceToday = `${postRentOutDate.replace(/-/g, '')}0030002`; // 1-item mock bill -> submit 1 of 1 (Completed)
  const sgExtraCompletedPre = `${preCheckDate.replace(/-/g, '')}0030099`; // Extra 2-item Pre Check bill (fully Completed)

  const zPreInvoiceToday = `${preCheckDate.replace(/-/g, '')}1440001`; // 2-item mock bill -> submit 1 of 2 (partial in Pending)
  const zPostInvoiceToday = `${postRentOutDate.replace(/-/g, '')}1440001`; // 1-item mock bill -> submit 1 of 1 (Completed)
  const zYesterdayCompleted = `${addDaysToYMD(yesterday, -8).replace(/-/g, '')}1440009`; // Yesterday Zorucci Post Check (Completed)

  const records = [
    // --- SUITOR GUY (locCode: 702) ---
    // A. Partially checked Pre Check (1 of 3 items submitted -> stays in Pending with 1/3 done)
    {
      invoiceNo: sgPreInvoiceToday,
      brand: 'suitor_guy',
      checkType: 'pre_check',
      itemKey: 'MOCK-PRE-1-A',
      bookingItemId: 'MOCK-PRE-1-A',
      itemIndex: 0,
      qcDate: today,
      locCode: '702',
      locName: 'SG-Edappally',
      customerName: 'Rahul Menon',
      phoneNo: '9847012345',
      bookingDate: `${addDaysToYMD(today, -15)}T11:20:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 4)}T00:00:00+05:30`,
      bookingBy: 'Fariz',
      totalBookingItems: 3,
      itemCode: 'SG-TUX-3021',
      productName: 'Midnight Black Velvet Tuxedo',
      category: 'Suit',
      subCategory: 'Tuxedos',
      color: 'Black',
      size: '40',
      itemQuantity: 1,
      measurementPage: '302',
      bookingRemarks: 'Sleeve shortened 0.5 inch',
      qcRemarks: 'All checked except final steaming before dispatch',
      ...buildTasks(SUITOR_GUY_PRE_CHECK_TASKS, {
        collect_from_display: 'pass',
        bill_and_product: 'pass',
        detailed_costume_damage_check: 'pass',
        alteration: 'pass',
        pants_zip: 'pass',
        button_check: 'pass',
        stain_removal: 'pass',
        brushing: 'pass',
        thread_trimming: 'pass',
        lint_roll: 'pass',
        // proper_steaming & checked_by_and_date left unchecked intentionally
      }),
      inspectedBy: sgInspector,
      submittedAt: new Date(),
    },

    // B. Fully Completed Post Check (1 of 1 item -> moves to Completed Inspection, has 1 failed item)
    {
      invoiceNo: sgPostInvoiceToday,
      brand: 'suitor_guy',
      checkType: 'post_check',
      itemKey: 'MOCK-POST-2-A',
      bookingItemId: 'MOCK-POST-2-A',
      itemIndex: 0,
      qcDate: today,
      locCode: '702',
      locName: 'SG-Edappally',
      customerName: 'Nikhil Varghese',
      phoneNo: '9633005154',
      bookingDate: `${addDaysToYMD(postRentOutDate, -10)}T14:40:00+05:30`,
      deliveryDate: `${postRentOutDate}T00:00:00+05:30`,
      rentOutDate: `${postRentOutDate}T18:05:00+05:30`,
      expectedReturn: `${today}T00:00:00+05:30`,
      returnedDate: `${today}T11:30:00+05:30`,
      returnBy: 'Shamnad A S',
      totalBookingItems: 1,
      itemCode: 'SG-JOD-1094',
      productName: 'Emerald Green Jodhpuri Suit',
      category: 'Ethnic',
      subCategory: 'Jodhpuri',
      color: 'Emerald Green',
      size: '40',
      itemQuantity: 1,
      measurementPage: '109',
      bookingRemarks: 'Check brooch attachment',
      qcRemarks: 'Brooch pin missing on return; stain removed cleanly',
      ...buildTasks(SUITOR_GUY_POST_CHECK_TASKS, {
        bill_and_product: 'pass',
        damage_check: 'pass',
        missing_parts: 'fail',
        stain_removal: 'pass',
        brushing: 'pass',
        lint_roll: 'pass',
        thread_trimming: 'pass',
        proper_steaming: 'pass',
      }),
      inspectedBy: sgInspector,
      submittedAt: new Date(),
    },

    // C. Fully Completed 2-item Pre Check (all 12 tasks passed on both items)
    {
      invoiceNo: sgExtraCompletedPre,
      brand: 'suitor_guy',
      checkType: 'pre_check',
      itemKey: 'SG-DONE-PRE-1',
      bookingItemId: 'SG-DONE-PRE-1',
      itemIndex: 0,
      qcDate: today,
      locCode: '702',
      locName: 'SG-Edappally',
      customerName: 'Vishnu Prakash',
      phoneNo: '9847099112',
      bookingDate: `${addDaysToYMD(today, -12)}T10:15:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 3)}T00:00:00+05:30`,
      bookingBy: 'Fariz',
      totalBookingItems: 2,
      itemCode: 'SG-SUT-7701',
      productName: 'Charcoal Italian Wool 3-Piece Suit',
      category: 'Suit',
      subCategory: 'Three Piece Suits',
      color: 'Charcoal Grey',
      size: '42',
      itemQuantity: 1,
      measurementPage: '512',
      bookingRemarks: 'Ready in garment cover',
      qcRemarks: 'Ready for delivery',
      ...buildTasks(
        SUITOR_GUY_PRE_CHECK_TASKS,
        Object.fromEntries(SUITOR_GUY_PRE_CHECK_TASKS.map((t) => [t.key, 'pass']))
      ),
      inspectedBy: sgInspector,
      submittedAt: new Date(),
    },
    {
      invoiceNo: sgExtraCompletedPre,
      brand: 'suitor_guy',
      checkType: 'pre_check',
      itemKey: 'SG-DONE-PRE-2',
      bookingItemId: 'SG-DONE-PRE-2',
      itemIndex: 1,
      qcDate: today,
      locCode: '702',
      locName: 'SG-Edappally',
      customerName: 'Vishnu Prakash',
      phoneNo: '9847099112',
      bookingDate: `${addDaysToYMD(today, -12)}T10:15:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 3)}T00:00:00+05:30`,
      bookingBy: 'Fariz',
      totalBookingItems: 2,
      itemCode: 'SG-TIE-0311',
      productName: 'Silver Silk Necktie & Pocket Square',
      category: 'Accessories',
      subCategory: 'Ties',
      color: 'Silver',
      size: 'Free',
      itemQuantity: 1,
      measurementPage: '512',
      bookingRemarks: 'Packed with suit',
      qcRemarks: 'Checked and packed',
      ...buildTasks(
        SUITOR_GUY_PRE_CHECK_TASKS,
        Object.fromEntries(SUITOR_GUY_PRE_CHECK_TASKS.map((t) => [t.key, 'pass']))
      ),
      inspectedBy: sgInspector,
      submittedAt: new Date(),
    },

    // --- ZORUCCI (locCode: 144) ---
    // D. Partially checked Zorucci Pre Check (1 of 2 items submitted -> stays in Pending)
    {
      invoiceNo: zPreInvoiceToday,
      brand: 'zorucci',
      checkType: 'pre_check',
      itemKey: 'MOCK-Z-PRE-1-A',
      bookingItemId: 'MOCK-Z-PRE-1-A',
      itemIndex: 0,
      qcDate: today,
      locCode: '144',
      locName: 'Z-Edapally1',
      customerName: 'Ananya Krishnan',
      phoneNo: '9847055661',
      bookingDate: `${addDaysToYMD(today, -18)}T12:15:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 4)}T00:00:00+05:30`,
      bookingBy: 'Fathima',
      totalBookingItems: 2,
      itemCode: 'Z-LEH-4011',
      productName: 'Crimson Bridal Zardosi Lehenga',
      category: 'Lehenga',
      subCategory: 'Bridal Lehenga',
      color: 'Crimson Red',
      size: 'M',
      itemQuantity: 1,
      measurementPage: '112',
      bookingRemarks: 'Blouse hook tightening done',
      qcRemarks: 'Fabric, stitching & hooks verified; ready for rent',
      ...buildTasks(ZORUCCI_CHECK_TASKS, {
        fabric_condition: 'pass',
        stitching: 'pass',
        embellishments_work: 'pass',
        zips_hooks: 'pass',
        stains: 'pass',
        odor: 'pass',
        tears_damage: 'pass',
        missing_parts: 'pass',
        cleaning_required: 'pass',
        ready_for_rent: 'pass',
      }),
      inspectedBy: zInspector,
      submittedAt: new Date(),
    },

    // E. Fully Completed Zorucci Post Check (1 of 1 item -> moves to Completed Inspection, failed stains)
    {
      invoiceNo: zPostInvoiceToday,
      brand: 'zorucci',
      checkType: 'post_check',
      itemKey: 'MOCK-Z-POST-1-A',
      bookingItemId: 'MOCK-Z-POST-1-A',
      itemIndex: 0,
      qcDate: today,
      locCode: '144',
      locName: 'Z-Edapally1',
      customerName: 'Meera Nair',
      phoneNo: '9745088991',
      bookingDate: `${addDaysToYMD(postRentOutDate, -12)}T11:00:00+05:30`,
      deliveryDate: `${postRentOutDate}T00:00:00+05:30`,
      rentOutDate: `${postRentOutDate}T15:30:00+05:30`,
      expectedReturn: `${today}T00:00:00+05:30`,
      returnedDate: `${today}T10:45:00+05:30`,
      returnBy: 'Aiswarya',
      totalBookingItems: 1,
      itemCode: 'Z-GWN-2091',
      productName: 'Pastel Blush Sequin Reception Gown',
      category: 'Gown',
      subCategory: 'Reception Gown',
      color: 'Pastel Blush',
      size: 'S',
      itemQuantity: 1,
      measurementPage: '204',
      bookingRemarks: 'Verify side zip and sequins',
      qcRemarks: 'Light makeup stain near neckline — sent to dry cleaning',
      ...buildTasks(ZORUCCI_CHECK_TASKS, {
        fabric_condition: 'pass',
        stitching: 'pass',
        embellishments_work: 'pass',
        zips_hooks: 'pass',
        stains: 'fail',
        odor: 'pass',
        tears_damage: 'pass',
        missing_parts: 'pass',
        cleaning_required: 'fail',
        ready_for_rent: 'fail',
      }),
      inspectedBy: zInspector,
      submittedAt: new Date(),
    },

    // F. Yesterday Completed Zorucci Post Check (for date-range report testing)
    {
      invoiceNo: zYesterdayCompleted,
      brand: 'zorucci',
      checkType: 'post_check',
      itemKey: 'Z-YEST-1',
      bookingItemId: 'Z-YEST-1',
      itemIndex: 0,
      qcDate: yesterday,
      locCode: '144',
      locName: 'Z-Edapally1',
      customerName: 'Sneha Joseph',
      phoneNo: '9895112233',
      bookingDate: `${addDaysToYMD(yesterday, -20)}T13:00:00+05:30`,
      deliveryDate: `${addDaysToYMD(yesterday, -8)}T00:00:00+05:30`,
      rentOutDate: `${addDaysToYMD(yesterday, -8)}T16:10:00+05:30`,
      expectedReturn: `${yesterday}T00:00:00+05:30`,
      returnedDate: `${yesterday}T12:20:00+05:30`,
      returnBy: 'Aiswarya',
      totalBookingItems: 1,
      itemCode: 'Z-SAR-5510',
      productName: 'Ivory Organza Handwork Saree',
      category: 'Saree',
      subCategory: 'Designer Saree',
      color: 'Ivory Gold',
      size: 'Free',
      itemQuantity: 1,
      measurementPage: '188',
      bookingRemarks: 'Check border pearls',
      qcRemarks: 'Returned in great condition',
      ...buildTasks(ZORUCCI_CHECK_TASKS, {
        fabric_condition: 'pass',
        stitching: 'pass',
        embellishments_work: 'pass',
        zips_hooks: 'pass',
        stains: 'pass',
        odor: 'pass',
        tears_damage: 'pass',
        missing_parts: 'pass',
        cleaning_required: 'pass',
        ready_for_rent: 'pass',
      }),
      inspectedBy: zInspector,
      submittedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    },
  ];

  for (const rec of records) {
    await QualityCheck.findOneAndUpdate(
      { invoiceNo: rec.invoiceNo, checkType: rec.checkType, itemKey: rec.itemKey },
      { $set: rec },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  console.log(`✅ Seeded 2 QC test users & ${records.length} QualityCheck test documents into test DB!`);
  console.log(`   Date (today IST): ${today} | Pre Check delivery date (+3d): ${preCheckDate}`);
  console.log(`   Suitor Guy QC login -> empID: qc_sg_test  | password: password123 | locCode: 702 | brand: suitor_guy`);
  console.log(`   Zorucci QC login    -> empID: qc_z_test   | password: password123 | locCode: 144 | brand: zorucci`);

  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('❌ Seed failed:', err);
  await mongoose.disconnect();
  process.exit(1);
});
