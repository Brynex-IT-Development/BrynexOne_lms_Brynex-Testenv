import axios from 'axios';
import { resolveQcBrand } from '../model/QualityCheck.js';

export const DEFAULT_PRE_CHECK_OFFSET_DAYS = 3;

const DEFAULT_BOOKING_DELIVERY_URL =
  'https://rentalapi.rootments.live/api/GetBooking/GetBookingByDeliveryDate';
const DEFAULT_RETURN_DATE_URL =
  'https://rentalapi.rootments.live/api/GetBooking/GetReturnByReturnDate';

/**
 * Returns today's date in Asia/Kolkata (IST) as YYYY-MM-DD.
 */
export const getTodayIST = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
};

/**
 * Strict YYYY-MM-DD validation.
 */
export const isValidYMD = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return false;
  }
  const [y, m, d] = value.trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

/**
 * Extracts YYYY-MM-DD from an ISO date/datetime string (or returns '').
 */
export const extractYMD = (value) => {
  if (!value) return '';
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match && isValidYMD(match[1])) return match[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
};

/**
 * Calendar-safe date offset in UTC (immune to DST and local timezone shifts).
 * Example: addDaysToYMD('2026-12-11', 3) => '2026-12-14'
 */
export const addDaysToYMD = (ymd, deltaDays) => {
  const [y, m, d] = String(ymd).trim().split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

/**
 * Builds a deterministic item key so items inside an invoice match cleanly
 * between POS responses and MongoDB submissions.
 */
export const buildItemKey = ({ bookingItemId, itemCode, itemIndex = 0 }) => {
  const idStr = String(bookingItemId || '').trim();
  if (idStr) return idStr;
  const codeStr = String(itemCode || '').trim();
  if (codeStr) return `${codeStr}#${itemIndex}`;
  return `item#${itemIndex}`;
};

const pickFirst = (obj, keys, fallback = '') => {
  if (!obj || typeof obj !== 'object') return fallback;
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return fallback;
};

const unwrapExternalList = (rawData) => {
  if (!rawData) return [];
  if (Array.isArray(rawData)) return rawData;
  if (rawData.dataSet && Array.isArray(rawData.dataSet.data)) return rawData.dataSet.data;
  if (Array.isArray(rawData.dataSet)) return rawData.dataSet;
  if (Array.isArray(rawData.data)) return rawData.data;
  if (Array.isArray(rawData.items)) return rawData.items;
  return [];
};

const isCancelledRow = (row) => {
  if (!row || typeof row !== 'object') return false;
  if (row.isCancelled === true || row.IsCancelled === true || row.isDeleted === true) {
    return true;
  }
  const status = String(
    pickFirst(row, ['bookingStatus', 'BookingStatus', 'status', 'Status'], '')
  )
    .trim()
    .toLowerCase();
  return status === 'cancelled' || status === 'canceled' || status === 'deleted';
};

const normalizeItem = (rawItem, itemIndex, parentBooking = {}) => {
  const bookingItemId = String(
    pickFirst(rawItem, ['bookingItemId', 'BookingItemId', 'lineItemId', 'LineItemId', 'itemId', 'ItemId', 'id'], '')
  ).trim();
  const itemCode = String(
    pickFirst(rawItem, ['itemCode', 'ItemCode', 'productCode', 'ProductCode', 'sku', 'SKU', 'barcode', 'Barcode'], '')
  ).trim();
  const productName = String(
    pickFirst(rawItem, ['productName', 'ProductName', 'itemName', 'ItemName', 'name', 'Name'], '')
  ).trim();
  const category = String(
    pickFirst(rawItem, ['category', 'Category', 'categoryName', 'CategoryName'], '')
  ).trim();
  const subCategory = String(
    pickFirst(rawItem, ['subCategory', 'SubCategory', 'subCategoryName', 'SubCategoryName', 'subcategory'], '')
  ).trim();
  const color = String(
    pickFirst(rawItem, ['color', 'Color', 'colour', 'Colour', 'itemColor', 'ItemColor', 'productColor'], '')
  ).trim();
  const size = String(
    pickFirst(rawItem, ['size', 'Size', 'itemSize', 'ItemSize'], '')
  ).trim();
  const measurementPage = String(
    pickFirst(
      rawItem,
      ['measurementPage', 'MeasurementPage', 'measurement', 'Measurement', 'measurementNo', 'MeasurementNo'],
      parentBooking.measurementPage || ''
    )
  ).trim();
  const bookingRemarks = String(
    pickFirst(
      rawItem,
      ['remarks', 'Remarks', 'itemRemarks', 'ItemRemarks', 'notes', 'Notes'],
      parentBooking.remarks || ''
    )
  ).trim();
  const quantity = Math.max(
    1,
    Number(pickFirst(rawItem, ['quantity', 'Quantity', 'qty', 'Qty'], 1)) || 1
  );

  const itemKey = buildItemKey({ bookingItemId, itemCode, itemIndex });

  return {
    itemKey,
    bookingItemId,
    itemIndex,
    itemCode,
    productName,
    category,
    subCategory,
    color,
    size,
    quantity,
    measurementPage,
    remarks: bookingRemarks,
  };
};

/**
 * Normalizes external Rootments POS records into a uniform booking[] shape.
 * Supports BOTH:
 * 1) Grouped booking objects containing `items[]` (preferred POS response)
 * 2) Flat item rows sharing the same `invoiceNo` (auto-grouped by invoiceNo)
 * 3) Header-only booking rows (with `quantity` and no `items[]`)
 */
export const normalizeExternalBookings = (rawList, { checkType, locCode, qcDate, brand }) => {
  const grouped = new Map();

  for (const row of rawList || []) {
    if (!row || typeof row !== 'object' || isCancelledRow(row)) continue;

    const invoiceNo = String(
      pickFirst(row, ['invoiceNo', 'InvoiceNo', 'billNo', 'BillNo', 'bookingNo', 'BookingNo'], '')
    ).trim();
    if (!invoiceNo) continue;

    const rowLocCode = String(
      pickFirst(row, ['locCode', 'LocCode', 'storeCode', 'StoreCode'], locCode || '')
    ).trim();
    const locName = String(
      pickFirst(row, ['locName', 'LocName', 'storeName', 'StoreName'], '')
    ).trim();
    const customerName = String(
      pickFirst(row, ['customerName', 'CustomerName', 'customer', 'Customer'], '')
    ).trim();
    const phoneNo = String(
      pickFirst(row, ['phoneNo', 'PhoneNo', 'phone', 'Phone', 'mobile', 'Mobile'], '')
    ).trim();
    const bookingDate = String(
      pickFirst(row, ['bookingDate', 'BookingDate'], '')
    ).trim();
    const deliveryDate = String(
      pickFirst(row, ['deliveryDate', 'DeliveryDate'], '')
    ).trim();
    const rentOutDate = String(
      pickFirst(row, ['rentOutDate', 'RentOutDate', 'rentoutDate'], '')
    ).trim();
    const expectedReturn = String(
      pickFirst(row, ['expectedReturn', 'ExpectedReturn', 'expectedReturnDate'], '')
    ).trim();
    const returnedDate = String(
      pickFirst(row, ['returnedDate', 'ReturnedDate', 'returnDate', 'ReturnDate'], '')
    ).trim();
    const bookingBy = String(
      pickFirst(row, ['bookingBy', 'BookingBy'], '')
    ).trim();
    const returnBy = String(
      pickFirst(row, ['returnBy', 'ReturnBy'], '')
    ).trim();
    const measurementPage = String(
      pickFirst(row, ['measurementPage', 'MeasurementPage', 'measurement', 'Measurement'], '')
    ).trim();
    const remarks = String(
      pickFirst(row, ['remarks', 'Remarks', 'notes', 'Notes'], '')
    ).trim();
    const bookingStatus = String(
      pickFirst(
        row,
        ['bookingStatus', 'BookingStatus', 'status', 'Status'],
        checkType === 'post_check' ? 'Returned' : 'Booked'
      )
    ).trim();
    const declaredQty = Number(pickFirst(row, ['quantity', 'Quantity', 'itemCount', 'ItemCount'], 0)) || 0;

    let booking = grouped.get(invoiceNo);
    if (!booking) {
      const resolvedBrand = resolveQcBrand({
        brand,
        locCode: rowLocCode || locCode,
        locName,
      });
      const checkLabel = checkType === 'post_check' ? 'Post Check' : 'Pre Check';
      booking = {
        invoiceNo,
        brand: resolvedBrand,
        brandLabel: resolvedBrand === 'zorucci' ? 'Zorucci' : 'Suitor Guy',
        checkType,
        checkLabel,
        qcStage: checkLabel,
        qcDate,
        locCode: rowLocCode || String(locCode || ''),
        locName,
        customerName,
        phoneNo,
        bookingStatus,
        bookingDate,
        deliveryDate,
        rentOutDate,
        expectedReturn,
        returnedDate,
        displayRentOutDate:
          checkType === 'pre_check'
            ? deliveryDate || rentOutDate
            : rentOutDate || deliveryDate,
        bookingBy,
        returnBy,
        measurementPage,
        remarks,
        declaredQty,
        items: [],
      };
      grouped.set(invoiceNo, booking);
    }

    const nestedItems = Array.isArray(row.items)
      ? row.items
      : Array.isArray(row.Items)
        ? row.Items
        : Array.isArray(row.products)
          ? row.products
          : Array.isArray(row.lineItems)
            ? row.lineItems
            : null;

    if (nestedItems && nestedItems.length > 0) {
      for (const rawItem of nestedItems) {
        booking.items.push(normalizeItem(rawItem, booking.items.length, booking));
      }
    } else {
      // Check if this flat row carries item-level fields directly
      const hasFlatItemFields = Boolean(
        pickFirst(row, ['productName', 'ProductName', 'itemName', 'ItemName', 'itemCode', 'ItemCode', 'category', 'Category', 'subCategory', 'SubCategory'], '')
      );
      if (hasFlatItemFields) {
        booking.items.push(normalizeItem(row, booking.items.length, booking));
      }
    }
  }

  // Finalize item counts and handle header-only rows gracefully
  const results = [];
  for (const booking of grouped.values()) {
    if (booking.items.length === 0) {
      const count = Math.max(1, booking.declaredQty || 1);
      for (let i = 0; i < count; i += 1) {
        booking.items.push(
          normalizeItem(
            {
              productName: count > 1 ? `Item ${i + 1}` : 'Rental Item',
              itemCode: `${booking.invoiceNo}-${i + 1}`,
              measurementPage: booking.measurementPage,
              remarks: booking.remarks,
            },
            i,
            booking
          )
        );
      }
    }

    booking.totalItems = booking.items.length;
    delete booking.declaredQty;
    results.push(booking);
  }

  // Sort deterministically by delivery/return date ASC, then invoiceNo ASC
  results.sort((a, b) => {
    const da = checkType === 'pre_check' ? a.deliveryDate : a.returnedDate;
    const db = checkType === 'pre_check' ? b.deliveryDate : b.returnedDate;
    if (da !== db) return String(da).localeCompare(String(db));
    return a.invoiceNo.localeCompare(b.invoiceNo);
  });

  return results;
};

/**
 * Generates realistic mock Pre Check (deliveryDate = date + 3) and Post Check
 * (returnedDate = date) bookings so the Flutter app can be tested end-to-end
 * before the external Rootments POS endpoints go live.
 */
export const buildMockExternalBookings = ({ date, preCheckDate, locCode, brand }) => {
  const storeCode = String(locCode || '702');
  const resolvedBrand = resolveQcBrand({ brand, locCode: storeCode });
  const isZorucci = resolvedBrand === 'zorucci';
  const postRentOutDate = addDaysToYMD(date, -9);

  if (isZorucci) {
    const preCheckRaw = [
      {
        invoiceNo: `${preCheckDate.replace(/-/g, '')}1440001`,
        customerName: 'Ananya Krishnan',
        phoneNo: '9847055661',
        locCode: storeCode,
        locName: 'Z-Edapally1',
        bookingStatus: 'Booked',
        bookingBy: 'Fathima',
        bookingDate: `${addDaysToYMD(date, -18)}T12:15:00+05:30`,
        deliveryDate: `${preCheckDate}T00:00:00+05:30`,
        expectedReturn: `${addDaysToYMD(preCheckDate, 4)}T00:00:00+05:30`,
        quantity: 2,
        remarks: 'Check dupatta embellishments',
        items: [
          {
            bookingItemId: 'MOCK-Z-PRE-1-A',
            itemCode: 'Z-LEH-4011',
            productName: 'Crimson Bridal Zardosi Lehenga',
            category: 'Lehenga',
            subCategory: 'Bridal Lehenga',
            color: 'Crimson Red',
            size: 'M',
            quantity: 1,
            measurementPage: '112',
            remarks: 'Blouse hook tightening done',
          },
          {
            bookingItemId: 'MOCK-Z-PRE-1-B',
            itemCode: 'Z-DUP-4012',
            productName: 'Sheer Embroidered Net Dupatta',
            category: 'Dupatta',
            subCategory: 'Bridal Dupatta',
            color: 'Gold & Crimson',
            size: 'Free',
            quantity: 1,
            measurementPage: '112',
            remarks: 'Steam lightly',
          },
        ],
      },
    ];

    const postCheckRaw = [
      {
        invoiceNo: `${postRentOutDate.replace(/-/g, '')}1440001`,
        customerName: 'Meera Nair',
        phoneNo: '9745088991',
        locCode: storeCode,
        locName: 'Z-Edapally1',
        bookingStatus: 'Returned',
        returnBy: 'Aiswarya',
        bookingDate: `${addDaysToYMD(postRentOutDate, -12)}T11:00:00+05:30`,
        deliveryDate: `${postRentOutDate}T00:00:00+05:30`,
        rentOutDate: `${postRentOutDate}T15:30:00+05:30`,
        expectedReturn: `${date}T00:00:00+05:30`,
        returnedDate: `${date}T10:45:00+05:30`,
        quantity: 1,
        remarks: 'Check lower flare hem',
        items: [
          {
            bookingItemId: 'MOCK-Z-POST-1-A',
            itemCode: 'Z-GWN-2091',
            productName: 'Pastel Blush Sequin Reception Gown',
            category: 'Gown',
            subCategory: 'Reception Gown',
            color: 'Pastel Blush',
            size: 'S',
            quantity: 1,
            measurementPage: '204',
            remarks: 'Verify side zip and sequins',
          },
        ],
      },
    ];

    return {
      preCheckBookings: normalizeExternalBookings(preCheckRaw, {
        checkType: 'pre_check',
        locCode: storeCode,
        qcDate: date,
        brand: resolvedBrand,
      }),
      postCheckBookings: normalizeExternalBookings(postCheckRaw, {
        checkType: 'post_check',
        locCode: storeCode,
        qcDate: date,
        brand: resolvedBrand,
      }),
    };
  }

  const preCheckRaw = [
    {
      invoiceNo: `${preCheckDate.replace(/-/g, '')}0030001`,
      customerName: 'Rahul Menon',
      phoneNo: '9847012345',
      locCode: storeCode,
      locName: 'SG-Edappally',
      bookingStatus: 'Booked',
      bookingBy: 'Fariz',
      bookingDate: `${addDaysToYMD(date, -15)}T11:20:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 4)}T00:00:00+05:30`,
      quantity: 3,
      measurementPage: '302',
      remarks: 'Check sleeve length and cuff buttons',
      items: [
        {
          bookingItemId: 'MOCK-PRE-1-A',
          itemCode: 'SG-TUX-3021',
          productName: 'Midnight Black Velvet Tuxedo',
          category: 'Suit',
          subCategory: 'Tuxedos',
          color: 'Black',
          size: '40',
          quantity: 1,
          measurementPage: '302',
          remarks: 'Sleeve shortened 0.5 inch',
        },
        {
          bookingItemId: 'MOCK-PRE-1-B',
          itemCode: 'SG-SHT-1140',
          productName: 'Ivory Pleated Tuxedo Shirt',
          category: 'Shirt',
          subCategory: 'Formal Shirts',
          color: 'Ivory',
          size: '40',
          quantity: 1,
          measurementPage: '302',
          remarks: 'Extra stud buttons required',
        },
        {
          bookingItemId: 'MOCK-PRE-1-C',
          itemCode: 'SG-BOW-0082',
          productName: 'Satin Black Bow Tie',
          category: 'Accessories',
          subCategory: 'Bow Ties',
          color: 'Black',
          size: 'Free',
          quantity: 1,
          measurementPage: '302',
          remarks: 'Pack with pocket square',
        },
      ],
    },
    {
      invoiceNo: `${preCheckDate.replace(/-/g, '')}0030002`,
      customerName: 'Arjun Nair',
      phoneNo: '9745011223',
      locCode: storeCode,
      locName: 'SG-Edappally',
      bookingStatus: 'Booked',
      bookingBy: 'Imran Sait',
      bookingDate: `${addDaysToYMD(date, -20)}T15:10:00+05:30`,
      deliveryDate: `${preCheckDate}T00:00:00+05:30`,
      expectedReturn: `${addDaysToYMD(preCheckDate, 3)}T00:00:00+05:30`,
      quantity: 2,
      measurementPage: '418',
      remarks: 'Wedding reception set',
      items: [
        {
          bookingItemId: 'MOCK-PRE-2-A',
          itemCode: 'SG-SHW-8820',
          productName: 'Ivory Zari Embroidered Sherwani',
          category: 'Ethnic',
          subCategory: 'Sherwani',
          color: 'Ivory',
          size: '42',
          quantity: 1,
          measurementPage: '418',
          remarks: 'Check embroidery near collar',
        },
        {
          bookingItemId: 'MOCK-PRE-2-B',
          itemCode: 'SG-STL-0412',
          productName: 'Maroon Banarasi Stole',
          category: 'Accessories',
          subCategory: 'Stoles',
          color: 'Maroon',
          size: 'Free',
          quantity: 1,
          measurementPage: '418',
          remarks: 'Steam gently',
        },
      ],
    },
  ];

  const postCheckRaw = [
    {
      invoiceNo: `${postRentOutDate.replace(/-/g, '')}0030001`,
      customerName: 'Abhiram S Kumar',
      phoneNo: '8089815292',
      locCode: storeCode,
      locName: 'SG-Edappally',
      bookingStatus: 'Returned',
      returnBy: 'Shamnad A S',
      bookingDate: `${addDaysToYMD(postRentOutDate, -14)}T10:00:00+05:30`,
      deliveryDate: `${postRentOutDate}T00:00:00+05:30`,
      rentOutDate: `${postRentOutDate}T16:25:00+05:30`,
      expectedReturn: `${date}T00:00:00+05:30`,
      returnedDate: `${date}T10:15:00+05:30`,
      quantity: 3,
      measurementPage: '215',
      remarks: 'Returned on time',
      items: [
        {
          bookingItemId: 'MOCK-POST-1-A',
          itemCode: 'SG-TUX-2150',
          productName: 'Royal Navy 3-Piece Tuxedo',
          category: 'Suit',
          subCategory: 'Tuxedos',
          color: 'Royal Navy',
          size: '38',
          quantity: 1,
          measurementPage: '215',
          remarks: 'Check trouser hem for dust stains',
        },
        {
          bookingItemId: 'MOCK-POST-1-B',
          itemCode: 'SG-VST-2151',
          productName: 'Navy Satin Waistcoat',
          category: 'Suit',
          subCategory: 'Waistcoats',
          color: 'Navy',
          size: '38',
          quantity: 1,
          measurementPage: '215',
          remarks: 'Verify all 5 buttons intact',
        },
        {
          bookingItemId: 'MOCK-POST-1-C',
          itemCode: 'SG-SHO-0911',
          productName: 'Black Patent Derby Shoes',
          category: 'Footwear',
          subCategory: 'Formal Shoes',
          color: 'Black',
          size: '9',
          quantity: 1,
          measurementPage: '215',
          remarks: 'Check sole & laces',
        },
      ],
    },
    {
      invoiceNo: `${postRentOutDate.replace(/-/g, '')}0030002`,
      customerName: 'Nikhil Varghese',
      phoneNo: '9633005154',
      locCode: storeCode,
      locName: 'SG-Edappally',
      bookingStatus: 'Returned',
      returnBy: 'Shamnad A S',
      bookingDate: `${addDaysToYMD(postRentOutDate, -10)}T14:40:00+05:30`,
      deliveryDate: `${postRentOutDate}T00:00:00+05:30`,
      rentOutDate: `${postRentOutDate}T18:05:00+05:30`,
      expectedReturn: `${date}T00:00:00+05:30`,
      returnedDate: `${date}T11:30:00+05:30`,
      quantity: 1,
      measurementPage: '109',
      remarks: 'Check brooch attachment',
      items: [
        {
          bookingItemId: 'MOCK-POST-2-A',
          itemCode: 'SG-JOD-1094',
          productName: 'Emerald Green Jodhpuri Suit',
          category: 'Ethnic',
          subCategory: 'Jodhpuri',
          color: 'Emerald Green',
          size: '40',
          quantity: 1,
          measurementPage: '109',
          remarks: 'Brooch included',
        },
      ],
    },
  ];

  return {
    preCheckBookings: normalizeExternalBookings(preCheckRaw, {
      checkType: 'pre_check',
      locCode: storeCode,
      qcDate: date,
      brand: resolvedBrand,
    }),
    postCheckBookings: normalizeExternalBookings(postCheckRaw, {
      checkType: 'post_check',
      locCode: storeCode,
      qcDate: date,
      brand: resolvedBrand,
    }),
  };
};

/**
 * Fetches Pre Check (deliveryDate = date + 3 days) and Post Check (returnedDate = date)
 * bookings from the external Rootments POS APIs in parallel.
 */
export const fetchExternalQcBookings = async ({
  date,
  locCode,
  brand,
  preCheckOffsetDays = DEFAULT_PRE_CHECK_OFFSET_DAYS,
  useMock = false,
}) => {
  const preCheckDate = addDaysToYMD(date, preCheckOffsetDays);
  const postCheckDate = date;

  if (useMock || process.env.ENABLE_QC_MOCK === 'true') {
    const mocked = buildMockExternalBookings({ date, preCheckDate, locCode, brand });
    return {
      preCheckDate,
      postCheckDate,
      preCheckBookings: mocked.preCheckBookings,
      postCheckBookings: mocked.postCheckBookings,
      sourceMode: 'mock',
      upstreamErrors: { preCheck: null, postCheck: null },
    };
  }

  const bookingBaseUrl =
    process.env.ROOTMENTS_QC_BOOKING_URL || DEFAULT_BOOKING_DELIVERY_URL;
  const returnBaseUrl =
    process.env.ROOTMENTS_QC_RETURN_URL || DEFAULT_RETURN_DATE_URL;

  const preCheckUrl = `${bookingBaseUrl}?LocCode=${encodeURIComponent(
    locCode
  )}&DeliveryDateFrom=${encodeURIComponent(
    preCheckDate
  )}&DeliveryDateTo=${encodeURIComponent(preCheckDate)}`;

  const postCheckUrl = `${returnBaseUrl}?LocCode=${encodeURIComponent(
    locCode
  )}&ReturnDateFrom=${encodeURIComponent(
    postCheckDate
  )}&ReturnDateTo=${encodeURIComponent(postCheckDate)}`;

  const fetchSafe = async (url, label) => {
    try {
      const response = await axios.get(url, { timeout: 15000 });
      return { list: unwrapExternalList(response.data), error: null };
    } catch (err) {
      const status = err?.response?.status;
      const msg = status
        ? `Upstream ${label} API responded with HTTP ${status}`
        : err.message || `Failed to reach ${label} API`;
      console.warn(`⚠️ [QC Service] ${msg} (${url})`);
      return { list: [], error: msg };
    }
  };

  const [preRes, postRes] = await Promise.all([
    fetchSafe(preCheckUrl, 'PreCheck Delivery'),
    fetchSafe(postCheckUrl, 'PostCheck Return'),
  ]);

  return {
    preCheckDate,
    postCheckDate,
    preCheckBookings: normalizeExternalBookings(preRes.list, {
      checkType: 'pre_check',
      locCode,
      qcDate: date,
      brand,
    }),
    postCheckBookings: normalizeExternalBookings(postRes.list, {
      checkType: 'post_check',
      locCode,
      qcDate: date,
      brand,
    }),
    sourceMode: 'live',
    upstreamErrors: {
      preCheck: preRes.error,
      postCheck: postRes.error,
    },
  };
};
