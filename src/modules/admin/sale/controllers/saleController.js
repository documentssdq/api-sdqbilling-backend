const { BaseController } = require('../../../../core');
const SaleService = require('../services/saleService');

class SaleController extends BaseController {
  async getAll(req, res) {
    try {
      const pageNum = parseInt(req.query.page, 10) || 1;
      const limitNum = parseInt(req.query.limit, 10) || 1000;
      const search = req.query.search || '';
      const finYear = req.query.fin_year || '';
      const data = await SaleService.getAll(pageNum, limitNum, search, finYear);
      this.paginated(res, data.data, data.total, pageNum, limitNum, 'Sale fetched successfully');
    } catch (error) {
      this.error(res, error.message, 500);
    }
  }

  async getFinancialYears(req, res) {
    try {
      const years = await SaleService.getFinancialYears();
      this.success(res, years, 'Financial years fetched successfully');
    } catch (error) {
      this.error(res, error.message, 500);
    }
  }

  async getNextNumber(req, res) {
    try {
      const targetDate = req.query.invoice_date || req.query.date || new Date();
      const finYear = req.query.fin_year;
      const prefix = req.query.prefix;
      const saleNo = await SaleService.getNextSaleNo(targetDate, finYear, prefix);
      this.success(res, { sale_no: saleNo }, 'Next sale number generated successfully');
    } catch (error) {
      this.error(res, error.message, 500);
    }
  }

  async getById(req, res) {
    try {
      const data = await SaleService.getById(req.params.id);
      if (!data) return this.error(res, 'Sale not found', 404);
      this.success(res, data, 'Sale fetched successfully');
    } catch (error) {
      this.error(res, error.message, 500);
    }
  }

  async create(req, res) {
    try {
      const data = await SaleService.create(req.body);
      // Log Activities //
      await this.logActivity(req, 'Sale', data._id, 'CREATE', req.body);
      this.success(res, data, 'Sale created successfully', 201);
    } catch (error) {
      this.error(res, error.message, 400);
    }
  }

  async update(req, res) {
    try {
      const data = await SaleService.update(req.params.id, req.body);
      // Log Activities //
      await this.logActivity(req, 'Sale', req.params.id, 'UPDATE', req.body);
      this.success(res, data, 'Sale updated successfully');
    } catch (error) {
      this.error(res, error.message, 400);
    }
  }

  async status(req, res) {
    try {
      const status = req.body.status === 1 || req.body.status === true;
      const data = await SaleService.status(req.params.id, status);
      //  Log Activities //
      await this.logActivity(req, 'Sale', req.params.id, 'STATUS', req.body);
      this.success(res, data, 'Sale status updated successfully');
    } catch (error) {
      this.error(res, error.message, 400);
    }
  }

  async delete(req, res) {
    try {
      const data = await SaleService.getById(req.params.id);
      // Log Activities //
      await this.logActivity(req, 'Sale', req.params.id, 'DELETE', data);
      await SaleService.delete(req.params.id);
      this.success(res, null, 'Sale deleted successfully');
    } catch (error) {
      this.error(res, error.message, 500);
    }
  }
}

module.exports = new SaleController();
