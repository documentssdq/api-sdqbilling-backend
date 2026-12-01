const express = require('express');
const saleController = require('../controllers/saleController');
const { validate, authenticate, permission } = require('../../../../middlewares');
const saleValidator = require('../validators/saleValidator');
const { moduleName } = require('../config/saleConfig');

const router = express.Router();

router.get('/', authenticate, permission(moduleName, 'READ'), saleController.getAll.bind(saleController));
router.get('/next-number', authenticate, permission(moduleName, 'READ'), saleController.getNextNumber.bind(saleController));
router.get('/financial-years', authenticate, permission(moduleName, 'READ'), saleController.getFinancialYears.bind(saleController));
router.get('/:id', authenticate, permission(moduleName, 'READ'), saleController.getById.bind(saleController));
router.post('/', authenticate, permission(moduleName, 'WRITE'), validate(saleValidator.createSale), saleController.create.bind(saleController));
router.put('/:id', authenticate, permission(moduleName, 'WRITE'), validate(saleValidator.updateSale), saleController.update.bind(saleController));
router.patch('/status/:id', authenticate, permission(moduleName, 'WRITE'), saleController.status.bind(saleController));
router.delete('/:id', authenticate, permission(moduleName, 'DELETE'), saleController.delete.bind(saleController));

module.exports = router;
