const mongoose = require('mongoose');
const Sale = require('../models/saleModel');
const SaleDetails = require('../models/saleDetailsModel');
const Saleorder = require('../../saleorder/models/saleorderModel');
const SaleorderDetails = require('../../saleorder/models/saleorderDetailsModel');

// Require referenced models so mongoose registers them for populate
require('../../partys/models/partysModel');
require('../../services/models/servicesModel');
require('../../categorys/models/categorysModel');
require('../../subcategorys/models/subcategorysModel');
require('../../unit/models/unitModel');
require('../../currency/models/currencyModel');
require('../../countries/models/countriesModel');
require('../../city/models/cityModel');

const { formatPagination } = require('../../../../utils/helpers');
const logger = require('../../../../services/logger');

const extractRefId = (val) => {
  if (!val) return null;
  if (typeof val === 'object') {
    return val._id || val.id || null;
  }
  const str = String(val).trim();
  return str || null;
};

const toFiniteNumber = (val, fallback = 0) => {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
};

module.exports = {
  getFinancialYear(date = new Date()) {
    const d = new Date(date);
    const valid = !isNaN(d.getTime());
    const year = valid ? d.getFullYear() : new Date().getFullYear();
    const month = valid ? d.getMonth() : new Date().getMonth();
    const startYear = month >= 3 ? year : year - 1;
    return `${startYear}-${startYear + 1}`;
  },

  async getFinancialYears() {
    try {
      const START_YEAR = 2026;
      const distinctYears = await Sale.distinct('fin_year');
      const currentFY = this.getFinancialYear();
      const allYears = new Set();
      allYears.add(currentFY);

      if (Array.isArray(distinctYears)) {
        distinctYears.forEach((y) => {
          if (y && typeof y === 'string') {
            const startY = parseInt(y.split('-')[0], 10);
            if (!isNaN(startY) && startY >= START_YEAR) {
              allYears.add(y.trim());
            }
          }
        });
      }

      return Array.from(allYears).sort().reverse();
    } catch (error) {
      logger.error('Error in getFinancialYears Sale:', error);
      return [this.getFinancialYear()];
    }
  },

  async getNextSaleNo(targetDate = new Date(), customFinYear = null, customPrefix = null) {
    try {
      let basePrefix = customPrefix ? String(customPrefix).trim() : null;
      if (!basePrefix) {
        try {
          const SettingsService = require('../../settings/services/settingsService');
          const settingItem =
            (await SettingsService.getByIdOrKey("setting('prefixes.sale')")) ||
            (await SettingsService.getByIdOrKey('prefixes.sale')) ||
            (await SettingsService.getByIdOrKey("setting('sale.prefix')")) ||
            (await SettingsService.getByIdOrKey('sale.prefix')) ||
            (await SettingsService.getByIdOrKey("setting('general.sale_prefix')")) ||
            (await SettingsService.getByIdOrKey('general.sale_prefix')) ||
            (await SettingsService.getByIdOrKey("setting('prefixes.invoice')")) ||
            (await SettingsService.getByIdOrKey('prefixes.invoice'));
          if (settingItem && settingItem.value) {
            basePrefix = String(settingItem.value).trim();
          }
        } catch (e) {
          // fallback
        }
      }
      if (!basePrefix) {
        basePrefix = 'INV';
      }
      basePrefix = basePrefix.replace(/\/+$/, '');

      const fy =
        customFinYear && typeof customFinYear === 'string' && customFinYear.trim() && customFinYear !== 'All'
          ? customFinYear.trim()
          : this.getFinancialYear(targetDate);
      const escaped = basePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedFy = fy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const newRegex = new RegExp(`^${escaped}/(\\d+)/${escapedFy}$`, 'i');
      const legacyRegex = new RegExp(`^${escaped}/${escapedFy}/(\\d+)$`, 'i');

      const [fyCount, fyRecords, matchingPrefixRecords] = await Promise.all([
        Sale.countDocuments({ fin_year: fy }),
        Sale.find({ fin_year: fy }).select('sale_no').lean(),
        Sale.find({
          $or: [
            { sale_no: { $regex: `^${escaped}/\\d+/${escapedFy}$`, $options: 'i' } },
            { sale_no: { $regex: `^${escaped}/${escapedFy}/\\d+$`, $options: 'i' } },
          ],
        })
          .select('sale_no')
          .lean(),
      ]);

      let maxSeq = 0;
      for (const s of [...fyRecords, ...matchingPrefixRecords]) {
        const match = s.sale_no
          ? s.sale_no.match(newRegex) || s.sale_no.match(legacyRegex)
          : null;
        if (match && match[1]) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxSeq) {
            maxSeq = num;
          }
        }
      }

      let seq = Math.max(fyCount, maxSeq) + 1;
      let candidate = `${basePrefix}/${String(seq).padStart(4, '0')}/${fy}`;
      while (await Sale.exists({ sale_no: candidate })) {
        seq += 1;
        candidate = `${basePrefix}/${String(seq).padStart(4, '0')}/${fy}`;
      }

      return candidate;
    } catch (error) {
      logger.error('Error in getNextSaleNo:', error);
      const fy =
        customFinYear && typeof customFinYear === 'string' && customFinYear.trim() && customFinYear !== 'All'
          ? customFinYear.trim()
          : this.getFinancialYear(targetDate);
      const basePrefix = (customPrefix ? String(customPrefix).trim() : 'INV').replace(/\/+$/, '');
      return `${basePrefix}/0001/${fy}`;
    }
  },

  async getAll(page = 1, limit = 10, search = '', fin_year = '') {
    try {
      const { skip } = formatPagination(page, limit);
      let query = {};

      if (fin_year && fin_year.trim() && fin_year !== 'All') {
        query.fin_year = fin_year.trim();
      }

      if (search && search.trim()) {
        const regex = new RegExp(search.trim(), 'i');
        const searchConditions = [
          { sale_no: regex },
          { invoice_no: regex },
          { remarks: regex },
          { fin_year: regex },
        ];
        if (query.fin_year) {
          query = {
            $and: [{ fin_year: query.fin_year }, { $or: searchConditions }],
          };
        } else {
          query.$or = searchConditions;
        }
      }

      const total = await Sale.countDocuments(query);
      const data = await Sale.find(query)
        .populate('saleorder_id', 'sale_order_no invoice_date final_amount isActive')
        .populate({
          path: 'customer_id',
          select: 'name phone email gstin address taxType currency_id country_id city_id',
          populate: [
            { path: 'country_id', select: 'name' },
            { path: 'city_id', select: 'name' },
          ],
        })
        .populate('currency_id', 'name code symbol')
        .sort({ invoice_date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit);

      return { data, total };
    } catch (error) {
      logger.error('Error in getAll Sale:', error);
      throw error;
    }
  },

  async getById(id) {
    try {
      const sale = await Sale.findById(id)
        .populate('saleorder_id', 'sale_order_no invoice_date final_amount isActive')
        .populate({
          path: 'customer_id',
          select: 'name phone email gstin address taxType currency_id country_id city_id',
          populate: [
            { path: 'country_id', select: 'name' },
            { path: 'city_id', select: 'name' },
          ],
        })
        .populate('currency_id', 'name code symbol');
      if (!sale) return null;

      const details = await SaleDetails.find({ sale_id: id })
        .populate({
          path: 'service_id',
          select: 'name hsn_code description category_id subcategory_id isActive',
          populate: [
            { path: 'category_id', select: 'name' },
            { path: 'subcategory_id', select: 'name' },
          ],
        })
        .populate('unit_id', 'name');

      const plain = sale.toObject();
      plain.items = details;
      plain.sale_details = details;
      return plain;
    } catch (error) {
      logger.error('Error in getById Sale:', error);
      throw error;
    }
  },

  /**
   * Sync changes from a Sale record (header + line items) back to its linked Saleorder
   * without overwriting sale_order_no or causing validation/cast errors.
   */
  async syncSaleorderFromSale(saleorderId, saleDoc, itemsArray = null, options = {}) {
    try {
      const soId = extractRefId(saleorderId);
      if (!soId || !mongoose.Types.ObjectId.isValid(String(soId))) {
        return null;
      }

      const existingSo = await Saleorder.findById(soId);
      if (!existingSo) {
        return null;
      }

      const customerId = extractRefId(saleDoc.customer_id);
      const currencyId = extractRefId(saleDoc.currency_id);
      const allowedTaxTypes = ['GST', 'VAT', 'None', ''];
      const taxType = allowedTaxTypes.includes(saleDoc.tax_type)
        ? saleDoc.tax_type
        : existingSo.tax_type || 'GST';
      const discountType = ['fixed', 'percentage'].includes(saleDoc.discount_type)
        ? saleDoc.discount_type
        : existingSo.discount_type || 'fixed';

      const soUpdateHeader = {
        currency_id: currencyId && mongoose.Types.ObjectId.isValid(String(currencyId)) ? currencyId : null,
        due_date: saleDoc.due_date || null,
        challan_date: saleDoc.challan_date || null,
        invoice_no:
          saleDoc.invoice_no !== undefined
            ? String(saleDoc.invoice_no || '').trim()
            : existingSo.invoice_no,
        tax_type: taxType,
        tax_percentage: toFiniteNumber(saleDoc.tax_percentage, existingSo.tax_percentage || 0),
        total_amount: toFiniteNumber(saleDoc.total_amount, 0),
        discount_type: discountType,
        discount: toFiniteNumber(saleDoc.discount, 0),
        discount_amount: toFiniteNumber(saleDoc.discount_amount, 0),
        tax_amount: toFiniteNumber(saleDoc.tax_amount, 0),
        round_off: toFiniteNumber(saleDoc.round_off, 0),
        final_amount: toFiniteNumber(saleDoc.final_amount, 0),
        remarks:
          saleDoc.remarks !== undefined
            ? String(saleDoc.remarks || '').trim()
            : existingSo.remarks,
        isActive:
          saleDoc.isActive !== undefined
            ? Boolean(saleDoc.isActive)
            : existingSo.isActive,
      };

      if (customerId && mongoose.Types.ObjectId.isValid(String(customerId))) {
        soUpdateHeader.customer_id = customerId;
      }

      if (options.syncInvoiceDate && saleDoc.invoice_date) {
        soUpdateHeader.invoice_date = saleDoc.invoice_date;
        if (saleDoc.fin_year && String(saleDoc.fin_year).trim()) {
          soUpdateHeader.fin_year = String(saleDoc.fin_year).trim();
        }
      }

      await Saleorder.findByIdAndUpdate(
        soId,
        { $set: soUpdateHeader },
        { new: true, runValidators: true }
      );

      if (Array.isArray(itemsArray)) {
        const soDetailsToInsert = itemsArray
          .map((item) => {
            const serviceId = extractRefId(item.service_id);
            const unitId = extractRefId(item.unit_id);
            if (
              !serviceId ||
              !unitId ||
              !mongoose.Types.ObjectId.isValid(String(serviceId)) ||
              !mongoose.Types.ObjectId.isValid(String(unitId))
            ) {
              return null;
            }
            return {
              saleorder_id: soId,
              service_id: serviceId,
              quantity: Math.max(0, toFiniteNumber(item.quantity, 1)),
              unit_id: unitId,
              rate: Math.max(0, toFiniteNumber(item.rate, 0)),
              discount: Math.max(0, toFiniteNumber(item.discount, 0)),
              total: toFiniteNumber(item.total, 0),
            };
          })
          .filter(Boolean);

        await SaleorderDetails.deleteMany({ saleorder_id: soId });
        if (soDetailsToInsert.length > 0) {
          await SaleorderDetails.insertMany(soDetailsToInsert);
        }
      }

      return await Saleorder.findById(soId);
    } catch (error) {
      logger.error('Error in syncSaleorderFromSale:', error);
      return null;
    }
  },

  async create(data) {
    try {
      const { items, sale_details, sync_so_invoice_date, ...headerData } = data;
      const rawItems = items || sale_details || [];

      delete headerData.id;
      delete headerData._id;

      // Normalize saleorder_id
      const normalizedSoId = extractRefId(headerData.saleorder_id);
      if (normalizedSoId) {
        if (!mongoose.Types.ObjectId.isValid(String(normalizedSoId))) {
          const err = new Error('Invalid Sale Order ID');
          err.statusCode = 400;
          throw err;
        }
        headerData.saleorder_id = normalizedSoId;
      } else {
        headerData.saleorder_id = null;
      }

      // Normalize customer_id
      const normalizedCustomerId = extractRefId(headerData.customer_id);
      if (normalizedCustomerId) {
        headerData.customer_id = normalizedCustomerId;
      }

      // Normalize currency_id
      const normalizedCurrencyId = extractRefId(headerData.currency_id);
      headerData.currency_id =
        normalizedCurrencyId && mongoose.Types.ObjectId.isValid(String(normalizedCurrencyId))
          ? normalizedCurrencyId
          : null;

      // Automatically assign fin_year based on invoice_date or current date
      if (!headerData.fin_year || !headerData.fin_year.trim()) {
        headerData.fin_year = this.getFinancialYear(headerData.invoice_date || new Date());
      } else {
        headerData.fin_year = headerData.fin_year.trim();
      }

      // Check sale_no or auto-generate
      if (!headerData.sale_no || !headerData.sale_no.trim()) {
        headerData.sale_no = await this.getNextSaleNo(headerData.invoice_date || new Date(), headerData.fin_year);
      } else {
        headerData.sale_no = headerData.sale_no.trim();
        const existing = await Sale.findOne({ sale_no: headerData.sale_no });
        if (existing) {
          const err = new Error(`Sale invoice number "${headerData.sale_no}" is already in use`);
          err.statusCode = 400;
          throw err;
        }
      }

      // Create sale header in Sale table
      const sale = await Sale.create(headerData);

      // Save line items in separate table sale_details
      if (Array.isArray(rawItems) && rawItems.length > 0) {
        const detailsToInsert = rawItems.map((item) => ({
          sale_id: sale._id,
          service_id: extractRefId(item.service_id),
          quantity: Math.max(0, toFiniteNumber(item.quantity, 1)),
          unit_id: extractRefId(item.unit_id),
          rate: Math.max(0, toFiniteNumber(item.rate, 0)),
          discount: Math.max(0, toFiniteNumber(item.discount, 0)),
          total: toFiniteNumber(item.total, 0),
        }));
        await SaleDetails.insertMany(detailsToInsert);
      }

      // Sync linked saleorder data if saleorder_id is set
      if (sale.saleorder_id) {
        await this.syncSaleorderFromSale(
          sale.saleorder_id,
          sale.toObject(),
          rawItems,
          { syncInvoiceDate: Boolean(sync_so_invoice_date) }
        );
      }

      return await this.getById(sale._id);
    } catch (error) {
      logger.error('Error in create Sale:', error);
      throw error;
    }
  },

  async update(id, data) {
    try {
      const existingSale = await Sale.findById(id);
      if (!existingSale) {
        const err = new Error('Sale not found');
        err.statusCode = 404;
        throw err;
      }

      const { items, sale_details, sync_so_invoice_date, ...headerData } = data;
      const rawItems = items || sale_details;

      delete headerData.id;
      delete headerData._id;

      // Normalize saleorder_id when provided
      if (Object.prototype.hasOwnProperty.call(headerData, 'saleorder_id')) {
        const normalizedSoId = extractRefId(headerData.saleorder_id);
        if (normalizedSoId) {
          if (!mongoose.Types.ObjectId.isValid(String(normalizedSoId))) {
            const err = new Error('Invalid Sale Order ID');
            err.statusCode = 400;
            throw err;
          }
          headerData.saleorder_id = normalizedSoId;
        } else {
          headerData.saleorder_id = null;
        }
      }

      // Normalize customer_id
      if (Object.prototype.hasOwnProperty.call(headerData, 'customer_id')) {
        const normalizedCustomerId = extractRefId(headerData.customer_id);
        if (normalizedCustomerId) {
          headerData.customer_id = normalizedCustomerId;
        }
      }

      // Normalize currency_id
      if (Object.prototype.hasOwnProperty.call(headerData, 'currency_id')) {
        const normalizedCurrencyId = extractRefId(headerData.currency_id);
        headerData.currency_id =
          normalizedCurrencyId && mongoose.Types.ObjectId.isValid(String(normalizedCurrencyId))
            ? normalizedCurrencyId
            : null;
      }

      // Ensure fin_year is updated if provided or if invoice_date changed
      if (headerData.fin_year && headerData.fin_year.trim()) {
        headerData.fin_year = headerData.fin_year.trim();
      } else if (headerData.invoice_date) {
        headerData.fin_year = this.getFinancialYear(headerData.invoice_date);
      }

      // Check sale_no uniqueness excluding current
      if (headerData.sale_no) {
        headerData.sale_no = headerData.sale_no.trim();
        const existing = await Sale.findOne({
          sale_no: headerData.sale_no,
          _id: { $ne: id },
        });
        if (existing) {
          const err = new Error(`Sale invoice number "${headerData.sale_no}" is already in use`);
          err.statusCode = 400;
          throw err;
        }
      }

      // Update sale header in Sale table
      const updatedSale = await Sale.findByIdAndUpdate(id, headerData, {
        new: true,
        runValidators: true,
      });

      // Update line items in separate table sale_details if provided
      if (Array.isArray(rawItems)) {
        await SaleDetails.deleteMany({ sale_id: id });
        if (rawItems.length > 0) {
          const detailsToInsert = rawItems.map((item) => ({
            sale_id: id,
            service_id: extractRefId(item.service_id),
            quantity: Math.max(0, toFiniteNumber(item.quantity, 1)),
            unit_id: extractRefId(item.unit_id),
            rate: Math.max(0, toFiniteNumber(item.rate, 0)),
            discount: Math.max(0, toFiniteNumber(item.discount, 0)),
            total: toFiniteNumber(item.total, 0),
          }));
          await SaleDetails.insertMany(detailsToInsert);
        }
      }

      // Sync linked saleorder data whenever saleorder_id exists
      const linkedSoId = updatedSale ? updatedSale.saleorder_id : null;
      if (linkedSoId) {
        const oldDate = existingSale.invoice_date
          ? new Date(existingSale.invoice_date).toISOString().slice(0, 10)
          : null;
        const newDate =
          updatedSale && updatedSale.invoice_date
            ? new Date(updatedSale.invoice_date).toISOString().slice(0, 10)
            : null;
        const invoiceDateChanged = Boolean(
          sync_so_invoice_date || (headerData.invoice_date && oldDate !== newDate)
        );

        await this.syncSaleorderFromSale(
          linkedSoId,
          updatedSale.toObject(),
          Array.isArray(rawItems) ? rawItems : null,
          { syncInvoiceDate: invoiceDateChanged }
        );
      }

      return await this.getById(id);
    } catch (error) {
      logger.error('Error in update Sale:', error);
      throw error;
    }
  },

  async status(id, status) {
    try {
      const updatedSale = await Sale.findByIdAndUpdate(
        id,
        { isActive: Boolean(status) },
        { new: true, runValidators: true }
      );
      return updatedSale;
    } catch (error) {
      logger.error('Error in status Sale:', error);
      throw error;
    }
  },

  async delete(id) {
    try {
      await SaleDetails.deleteMany({ sale_id: id });
      return await Sale.findByIdAndDelete(id);
    } catch (error) {
      logger.error('Error in delete Sale:', error);
      throw error;
    }
  },
};
