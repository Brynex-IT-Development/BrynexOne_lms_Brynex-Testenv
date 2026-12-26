import axios from 'axios';

export function getBridesberryApiUrl() {
  return (process.env.BRIDESBERRY_API_URL || 'https://jewels.brynexapparels.in').replace(/\/+$/, '');
}

export const BRIDESBERRY_MG_ROAD_LOC_CODE = '155';
export const BRIDESBERRY_MG_ROAD_STORE_NAME = 'BB MG Road';

const PAGE_LIMIT = 1000;
const MAX_PAGES = 20;
const REQUEST_TIMEOUT_MS = 15000;

/**
 * Checks whether a branch (by locCode or workingBranch name) is Brides Berry MG Road.
 */
export function isBridesberryStore(locCode, workingBranch = '') {
  if (locCode !== undefined && locCode !== null && String(locCode).trim() === BRIDESBERRY_MG_ROAD_LOC_CODE) {
    return true;
  }
  const name = String(workingBranch || '').trim().toLowerCase();
  if (!name) return false;
  return (
    name.includes('bridesberry') ||
    name.includes('brides berry') ||
    /^(?:b|bb)[\.\-\s]+mg\s*road/i.test(name) ||
    name.replace(/[^a-z0-9]/g, '') === 'bbmgroad'
  );
}

function createEmptyBucket() {
  return { bills: 0, qty: 0, value: 0 };
}

function toBucket(b = {}) {
  return {
    bills: Number(b?.bills) || 0,
    qty: Number(b?.qty) || 0,
    value: Number((Number(b?.value) || 0).toFixed(2)),
  };
}

function addBuckets(a = {}, b = {}) {
  return {
    bills: (Number(a?.bills) || 0) + (Number(b?.bills) || 0),
    qty: (Number(a?.qty) || 0) + (Number(b?.qty) || 0),
    value: Number(((Number(a?.value) || 0) + (Number(b?.value) || 0)).toFixed(2)),
  };
}

function normalizeEmpId(val) {
  return String(val || '').trim().toUpperCase();
}

function normalizeStaffKey(name) {
  return String(name || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function resolveStoreDisplayName(locCode, upstreamStoreName) {
  if (String(locCode || '').trim() === BRIDESBERRY_MG_ROAD_LOC_CODE) {
    return BRIDESBERRY_MG_ROAD_STORE_NAME;
  }
  return upstreamStoreName || BRIDESBERRY_MG_ROAD_STORE_NAME;
}

/**
 * Normalizes a jewellery-sales bucket structure ({ jewellery, accessories, mixed, total })
 * so it retains all native jewellery fields AND maps cleanly onto shoe-sales consumer fields
 * (shoe = jewellery + accessories, shirt = 0, mixed = mixed -> shoe + mixed === total).
 */
function normalizeCategoryBuckets(obj = {}) {
  const jewellery = toBucket(obj.jewellery);
  const accessories = toBucket(obj.accessories);
  const mixed = toBucket(obj.mixed);
  const total = toBucket(obj.total);
  const nonMixed = addBuckets(jewellery, accessories);

  return {
    shoe: nonMixed,
    shirt: createEmptyBucket(),
    mixed,
    jewellery,
    accessories,
    total,
  };
}

function normalizeLocCodeParam(locCode, fallback = BRIDESBERRY_MG_ROAD_LOC_CODE) {
  if (locCode === undefined || locCode === null) return fallback;
  const trimmed = String(locCode).trim();
  if (!trimmed || trimmed.toLowerCase() === 'undefined' || trimmed.toLowerCase() === 'null') {
    return fallback;
  }
  if (trimmed.toLowerCase() === 'all') {
    return ''; // Omit locCode when querying all stores
  }
  return trimmed;
}

/**
 * Fetches all pages from a Brides Berry jewellery-sales invoice endpoint (bookings or returns).
 */
async function fetchAllBridesberryPages(endpointType, { fromDate, toDate, locCode, storeName, branch, warehouse } = {}) {
  const effectiveLocCode = normalizeLocCodeParam(locCode, BRIDESBERRY_MG_ROAD_LOC_CODE);

  const allItems = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams();
    if (fromDate) params.set('fromDate', String(fromDate));
    if (toDate) params.set('toDate', String(toDate));
    if (effectiveLocCode) params.set('locCode', effectiveLocCode);
    if (storeName) params.set('storeName', String(storeName));
    if (branch) params.set('branch', String(branch));
    if (warehouse) params.set('warehouse', String(warehouse));
    params.set('limit', String(PAGE_LIMIT));
    params.set('page', String(page));

    const url = `${getBridesberryApiUrl()}/api/external/jewellery-sales/${endpointType}?${params.toString()}`;

    try {
      const { data } = await axios.get(url, { timeout: REQUEST_TIMEOUT_MS });
      const batch = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
          ? data.data
          : [];

      if (batch.length === 0) break;
      allItems.push(...batch);
      if (batch.length < PAGE_LIMIT) break;
    } catch (err) {
      if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
        console.warn(`⚠️ [BridesBerry] Timeout fetching ${endpointType} (page ${page})`);
      } else {
        console.error(`❌ [BridesBerry] Error fetching ${endpointType} (page ${page}):`, err?.response?.status || err.message);
      }
      break;
    }
  }

  return allItems;
}

export async function fetchBridesberryBookings(options = {}) {
  return fetchAllBridesberryPages('bookings', options);
}

export async function fetchBridesberryReturns(options = {}) {
  return fetchAllBridesberryPages('returns', options);
}

/**
 * Calls the upstream pre-aggregated store-wise summary API:
 * GET /api/external/jewellery-sales/summary
 */
export async function getBridesberrySummary({ fromDate, toDate, locCode = BRIDESBERRY_MG_ROAD_LOC_CODE } = {}) {
  const effectiveLocCode = normalizeLocCodeParam(locCode, BRIDESBERRY_MG_ROAD_LOC_CODE);

  const params = new URLSearchParams();
  if (fromDate) params.set('fromDate', String(fromDate));
  if (toDate) params.set('toDate', String(toDate));
  if (effectiveLocCode) params.set('locCode', effectiveLocCode);

  const url = `${getBridesberryApiUrl()}/api/external/jewellery-sales/summary?${params.toString()}`;

  try {
    const { data } = await axios.get(url, { timeout: REQUEST_TIMEOUT_MS });
    const rawStores = Array.isArray(data?.stores) ? data.stores : [];

    const stores = rawStores.map((s) => {
      const lc = String(s.locCode || effectiveLocCode).trim();
      return {
        locCode: lc,
        storeName: resolveStoreDisplayName(lc, s.storeName),
        ...normalizeCategoryBuckets(s),
      };
    });

    const grandBuckets = normalizeCategoryBuckets(data?.grandTotal || {});

    return {
      fromDate: data?.fromDate || fromDate || null,
      toDate: data?.toDate || toDate || null,
      locCode: data?.locCode ?? effectiveLocCode,
      stores,
      grandTotal: grandBuckets,
    };
  } catch (err) {
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      console.warn('⚠️ [BridesBerry] Timeout fetching summary');
    } else {
      console.error('❌ [BridesBerry] Error fetching summary:', err?.response?.status || err.message);
    }
    return {
      fromDate: fromDate || null,
      toDate: toDate || null,
      locCode: effectiveLocCode,
      stores: [],
      grandTotal: normalizeCategoryBuckets({}),
    };
  }
}

/**
 * Calls the upstream pre-aggregated salesperson-wise summary API:
 * GET /api/external/jewellery-sales/by-salesperson
 */
export async function getBridesberryBySalesperson({ fromDate, toDate, locCode = BRIDESBERRY_MG_ROAD_LOC_CODE } = {}) {
  const effectiveLocCode = normalizeLocCodeParam(locCode, BRIDESBERRY_MG_ROAD_LOC_CODE);

  const params = new URLSearchParams();
  if (fromDate) params.set('fromDate', String(fromDate));
  if (toDate) params.set('toDate', String(toDate));
  if (effectiveLocCode) params.set('locCode', effectiveLocCode);

  const url = `${getBridesberryApiUrl()}/api/external/jewellery-sales/by-salesperson?${params.toString()}`;

  try {
    const { data } = await axios.get(url, { timeout: REQUEST_TIMEOUT_MS });
    const rawSalespersons = Array.isArray(data?.salespersons) ? data.salespersons : [];

    const salespersons = rawSalespersons.map((sp) => {
      const empId = normalizeEmpId(sp.empId || sp.employeeId);
      const rawStores = Array.isArray(sp.stores) ? sp.stores : [];
      const stores = rawStores.map((st) => {
        const lc = String(st.locCode || effectiveLocCode).trim();
        return {
          locCode: lc,
          storeName: resolveStoreDisplayName(lc, st.storeName),
          ...normalizeCategoryBuckets(st),
        };
      });

      return {
        salesperson: String(sp.salesperson || sp.salesPerson || '').trim() || 'Unassigned',
        employeeId: empId,
        empId,
        ...normalizeCategoryBuckets(sp),
        stores,
      };
    });

    const grandBuckets = normalizeCategoryBuckets(data?.grandTotal || {});

    return {
      fromDate: data?.fromDate || fromDate || null,
      toDate: data?.toDate || toDate || null,
      locCode: data?.locCode ?? effectiveLocCode,
      salespersons,
      grandTotal: grandBuckets,
    };
  } catch (err) {
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      console.warn('⚠️ [BridesBerry] Timeout fetching by-salesperson');
    } else {
      console.error('❌ [BridesBerry] Error fetching by-salesperson:', err?.response?.status || err.message);
    }
    return {
      fromDate: fromDate || null,
      toDate: toDate || null,
      locCode: effectiveLocCode,
      salespersons: [],
      grandTotal: normalizeCategoryBuckets({}),
    };
  }
}

/**
 * Merges a Brides Berry summary into a Brynex shoe-sales summary response.
 */
export function mergeSalesSummaries(brynexSummary, bbSummary) {
  const baseStores = Array.isArray(brynexSummary?.stores) ? [...brynexSummary.stores] : [];
  const bbStores = Array.isArray(bbSummary?.stores) ? bbSummary.stores : [];

  const existingLocs = new Set(baseStores.map((s) => String(s.locCode || '')));
  let addedShoe = createEmptyBucket();
  let addedShirt = createEmptyBucket();
  let addedMixed = createEmptyBucket();
  let addedTotal = createEmptyBucket();
  let addedAny = false;

  for (const s of bbStores) {
    const lc = String(s.locCode || '');
    if (lc && !existingLocs.has(lc)) {
      baseStores.push(s);
      existingLocs.add(lc);
      addedShoe = addBuckets(addedShoe, s.shoe);
      addedShirt = addBuckets(addedShirt, s.shirt);
      addedMixed = addBuckets(addedMixed, s.mixed);
      addedTotal = addBuckets(addedTotal, s.total);
      addedAny = true;
    }
  }

  const baseGrand = brynexSummary?.grandTotal || {};
  const mergedGrand = addedAny
    ? {
        ...baseGrand,
        shoe: addBuckets(baseGrand.shoe, addedShoe),
        shirt: addBuckets(baseGrand.shirt, addedShirt),
        mixed: addBuckets(baseGrand.mixed, addedMixed),
        total: addBuckets(baseGrand.total, addedTotal),
      }
    : baseGrand;

  return {
    ...(brynexSummary || {}),
    stores: baseStores,
    grandTotal: mergedGrand,
  };
}

/**
 * Merges Brides Berry by-salesperson data into a Brynex shoe-sales/by-salesperson response.
 */
export function mergeSalesBySalesperson(brynexData, bbData) {
  const baseList = Array.isArray(brynexData?.salespersons)
    ? brynexData.salespersons.map((sp) => ({
        ...sp,
        stores: Array.isArray(sp.stores) ? [...sp.stores] : [],
      }))
    : [];
  const bbList = Array.isArray(bbData?.salespersons) ? bbData.salespersons : [];

  let addedShoe = createEmptyBucket();
  let addedShirt = createEmptyBucket();
  let addedMixed = createEmptyBucket();
  let addedTotal = createEmptyBucket();

  for (const bbSp of bbList) {
    const bbEmp = normalizeEmpId(bbSp.empId || bbSp.employeeId);
    const bbNameKey = normalizeStaffKey(bbSp.salesperson);

    const existing = baseList.find((sp) => {
      const spEmp = normalizeEmpId(sp.empId || sp.employeeId);
      if (bbEmp && spEmp && bbEmp === spEmp) return true;
      return bbNameKey && normalizeStaffKey(sp.salesperson) === bbNameKey;
    });

    if (existing) {
      const existingLocs = new Set(existing.stores.map((s) => String(s.locCode || '')));
      for (const st of bbSp.stores || []) {
        if (!existingLocs.has(String(st.locCode || ''))) {
          existing.stores.push(st);
          existing.shoe = addBuckets(existing.shoe, st.shoe);
          existing.shirt = addBuckets(existing.shirt, st.shirt);
          existing.mixed = addBuckets(existing.mixed, st.mixed);
          existing.total = addBuckets(existing.total, st.total);
          addedShoe = addBuckets(addedShoe, st.shoe);
          addedShirt = addBuckets(addedShirt, st.shirt);
          addedMixed = addBuckets(addedMixed, st.mixed);
          addedTotal = addBuckets(addedTotal, st.total);
        }
      }
    } else {
      baseList.push(bbSp);
      addedShoe = addBuckets(addedShoe, bbSp.shoe);
      addedShirt = addBuckets(addedShirt, bbSp.shirt);
      addedMixed = addBuckets(addedMixed, bbSp.mixed);
      addedTotal = addBuckets(addedTotal, bbSp.total);
    }
  }

  const baseGrand = brynexData?.grandTotal || {};
  return {
    ...(brynexData || {}),
    salespersons: baseList,
    grandTotal: {
      ...baseGrand,
      shoe: addBuckets(baseGrand.shoe, addedShoe),
      shirt: addBuckets(baseGrand.shirt, addedShirt),
      mixed: addBuckets(baseGrand.mixed, addedMixed),
      total: addBuckets(baseGrand.total, addedTotal),
    },
  };
}
