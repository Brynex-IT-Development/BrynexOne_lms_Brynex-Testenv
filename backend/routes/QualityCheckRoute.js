import express from 'express';
import { MiddilWare } from '../lib/middilWare.js';
import {
  getChecklistTemplate,
  getCompletedQualityChecks,
  getQualityCheckByInvoice,
  getQualityCheckList,
  submitQualityCheck,
} from '../controllers/QualityCheckController.js';

const router = express.Router();

/**
 * @swagger
 * /api/qc/checklist-template:
 *   get:
 *     tags: [Quality Control]
 *     summary: Get brand- and stage-specific QC checklist templates
 *     description: |
 *       Returns the official Quality Control checklist templates:
 *       - **Suitor Guy (`suitor_guy`)**: Pre Check (12 items) & Post Check (10 items); displays Category, Sub Category, Measurement, Remarks.
 *       - **Zorucci (`zorucci`)**: Same 10-item checklist across Pre Check and Post Check (grouped into `Quality checks` and `Condition checks`); displays Category, Color, Rent Out Date, QC Stage.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: brand
 *         schema:
 *           type: string
 *           enum: [suitor_guy, zorucci]
 *         description: Store brand (auto-detected from locCode / user profile if omitted)
 *       - in: query
 *         name: checkType
 *         schema:
 *           type: string
 *           enum: [pre_check, post_check]
 *         description: Optional stage filter (omit to receive both Pre Check and Post Check plus all brand templates)
 *       - in: query
 *         name: locCode
 *         schema:
 *           type: string
 *           example: "144"
 *         description: Optional store location code used to auto-detect brand (144/100/133/122 -> zorucci, others -> suitor_guy)
 *     responses:
 *       200:
 *         description: Checklist templates retrieved successfully.
 */
router.get('/checklist-template', MiddilWare, getChecklistTemplate);

/**
 * @swagger
 * /api/qc/list:
 *   get:
 *     tags: [Quality Control]
 *     summary: Get Pending & Completed QC bookings for a calendar date
 *     description: |
 *       Calls external Rootments POS APIs for the selected date:
 *       - **Pre Check**: bookings with `deliveryDate = date + 3 days` (3 days before rentout)
 *       - **Post Check**: returns with `returnedDate = date` (same day)
 *       Auto-detects brand (`suitor_guy` or `zorucci`), attaches the matching checklist templates and display metadata fields, merges results with saved MongoDB QC submissions, and splits bookings into `pending` and `completed`.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *           example: "2026-12-11"
 *         description: Selected calendar date (YYYY-MM-DD, defaults to today IST)
 *       - in: query
 *         name: locCode
 *         schema:
 *           type: string
 *           example: "702"
 *         description: Store location code (defaults to logged-in QC user's locCode)
 *       - in: query
 *         name: brand
 *         schema:
 *           type: string
 *           enum: [suitor_guy, zorucci]
 *         description: Optional brand override (auto-detected from locCode / store name if omitted)
 *       - in: query
 *         name: checkType
 *         schema:
 *           type: string
 *           enum: [all, pre_check, post_check]
 *         description: Optional filter by check type
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Optional search by customerName, invoiceNo, phoneNo, productName, itemCode, or color
 *       - in: query
 *         name: mock
 *         schema:
 *           type: boolean
 *         description: Pass true to return realistic brand-specific mock POS bookings for testing before external POS endpoints go live
 *     responses:
 *       200:
 *         description: Pending and completed QC bookings returned with brand templates and counts.
 *       400:
 *         description: Invalid date format or missing locCode.
 */
router.get('/list', MiddilWare, getQualityCheckList);

/**
 * @swagger
 * /api/qc/submit:
 *   post:
 *     tags: [Quality Control]
 *     summary: Submit (or update) QC checklist for a booking item
 *     description: |
 *       Saves the brand- & stage-specific checklist results (`pass`, `fail`, or `unchecked`) and `qcRemarks` for a single item into MongoDB:
 *       - **Suitor Guy Pre Check**: 12 tasks
 *       - **Suitor Guy Post Check**: 10 tasks
 *       - **Zorucci Pre & Post Check**: 10 tasks (`Quality checks` + `Condition checks`)
 *       Unchecked tasks are allowed on submit. Returns updated booking completion progress.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - invoiceNo
 *               - checkType
 *             properties:
 *               invoiceNo:
 *                 type: string
 *                 example: "202612140030001"
 *               brand:
 *                 type: string
 *                 enum: [suitor_guy, zorucci]
 *                 description: Optional (auto-detected from locCode / locName if omitted)
 *               checkType:
 *                 type: string
 *                 enum: [pre_check, post_check]
 *               qcDate:
 *                 type: string
 *                 example: "2026-12-11"
 *               locCode:
 *                 type: string
 *                 example: "702"
 *               locName:
 *                 type: string
 *                 example: "SG-Edappally"
 *               customerName:
 *                 type: string
 *                 example: "Rahul Menon"
 *               phoneNo:
 *                 type: string
 *                 example: "9847012345"
 *               deliveryDate:
 *                 type: string
 *                 example: "2026-12-14T00:00:00+05:30"
 *               rentOutDate:
 *                 type: string
 *                 example: "2026-12-02T16:25:00+05:30"
 *               totalBookingItems:
 *                 type: integer
 *                 example: 3
 *               bookingItemId:
 *                 type: string
 *                 example: "MOCK-PRE-1-A"
 *               itemIndex:
 *                 type: integer
 *                 example: 0
 *               itemCode:
 *                 type: string
 *                 example: "SG-TUX-3021"
 *               productName:
 *                 type: string
 *                 example: "Midnight Black Velvet Tuxedo"
 *               category:
 *                 type: string
 *                 example: "Suit"
 *               subCategory:
 *                 type: string
 *                 example: "Tuxedos"
 *               color:
 *                 type: string
 *                 example: "Crimson Red"
 *               measurementPage:
 *                 type: string
 *                 example: "302"
 *               bookingRemarks:
 *                 type: string
 *                 example: "Sleeve shortened 0.5 inch"
 *               qcRemarks:
 *                 type: string
 *                 example: "Missing cuff button replaced"
 *               tasks:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     key:
 *                       type: string
 *                     label:
 *                       type: string
 *                     status:
 *                       type: string
 *                       enum: [pass, fail, unchecked]
 *     responses:
 *       200:
 *         description: Quality check saved and booking completion progress returned.
 *       400:
 *         description: Missing or invalid required fields.
 */
router.post('/submit', MiddilWare, submitQualityCheck);

/**
 * @swagger
 * /api/qc/completed:
 *   get:
 *     tags: [Quality Control]
 *     summary: Get Completed QC inspections & reports from MongoDB
 *     description: Reads saved QC submissions directly from MongoDB (independent of external POS APIs) for the Completed Inspection section and QC Reports.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *           example: "2026-12-11"
 *         description: Single qcDate (YYYY-MM-DD)
 *       - in: query
 *         name: fromDate
 *         schema:
 *           type: string
 *         description: Start qcDate for report range (YYYY-MM-DD)
 *       - in: query
 *         name: toDate
 *         schema:
 *           type: string
 *         description: End qcDate for report range (YYYY-MM-DD)
 *       - in: query
 *         name: locCode
 *         schema:
 *           type: string
 *         description: Store location code (pass 'all' for all stores as admin)
 *       - in: query
 *         name: brand
 *         schema:
 *           type: string
 *           enum: [all, suitor_guy, zorucci]
 *         description: Optional brand filter
 *       - in: query
 *         name: checkType
 *         schema:
 *           type: string
 *           enum: [all, pre_check, post_check]
 *       - in: query
 *         name: overallStatus
 *         schema:
 *           type: string
 *           enum: [all, passed, failed, partial]
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Completed QC bookings, item submissions, and summary returned.
 */
router.get('/completed', MiddilWare, getCompletedQualityChecks);

/**
 * @swagger
 * /api/qc/booking/{invoiceNo}:
 *   get:
 *     tags: [Quality Control]
 *     summary: Get saved QC details for a specific invoice
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: invoiceNo
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: checkType
 *         schema:
 *           type: string
 *           enum: [pre_check, post_check]
 *     responses:
 *       200:
 *         description: Saved QC item submissions for the requested invoice.
 */
router.get('/booking/:invoiceNo', MiddilWare, getQualityCheckByInvoice);

export default router;
