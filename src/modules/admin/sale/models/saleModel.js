const mongoose = require('mongoose');

const saleSchema = new mongoose.Schema(
  {
    sale_no: {
      type: String,
      required: [true, 'Sale number is required'],
      trim: true,
      unique: true,
    },
    saleorder_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Saleorder',
      default: null,
    },
    customer_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Partys',
      required: [true, 'Customer is required'],
    },
    invoice_date: {
      type: Date,
      required: [true, 'Invoice date is required'],
      default: Date.now,
    },
    challan_date: {
      type: Date,
      default: null,
    },
    fin_year: {
      type: String,
      required: [true, 'Financial year is required'],
      trim: true,
      index: true,
    },
    due_date: {
      type: Date,
      default: null,
    },
    invoice_no: {
      type: String,
      trim: true,
      default: '',
    },
    currency_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Currency',
      default: null,
    },
    tax_type: {
      type: String,
      enum: ['GST', 'VAT', 'None', ''],
      default: 'GST',
    },
    tax_percentage: {
      type: Number,
      default: 0,
    },
    total_amount: {
      type: Number,
      default: 0,
    },
    discount_type: {
      type: String,
      enum: ['fixed', 'percentage'],
      default: 'fixed',
    },
    discount: {
      type: Number,
      default: 0,
    },
    discount_amount: {
      type: Number,
      default: 0,
    },
    tax_amount: {
      type: Number,
      default: 0,
    },
    round_off: {
      type: Number,
      default: 0,
    },
    final_amount: {
      type: Number,
      default: 0,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'sale',
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        return ret;
      },
    },
  }
);

saleSchema.index({ sale_no: 1 }, { unique: true });
saleSchema.index({ saleorder_id: 1 });
saleSchema.index({ customer_id: 1 });
saleSchema.index({ currency_id: 1 });
saleSchema.index({ invoice_date: -1 });
saleSchema.index({ challan_date: -1 });
saleSchema.index({ fin_year: 1 });

module.exports = mongoose.models.Sale || mongoose.model('Sale', saleSchema);
