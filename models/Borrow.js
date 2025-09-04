const mongoose = require('mongoose');

const borrowSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User ID is required']
  },
  bookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Book',
    required: [true, 'Book ID is required']
  },
  borrowDate: {
    type: Date,
    default: Date.now,
    required: true
  },
  returnDate: {
    type: Date,
    default: null
  },
  status: {
    type: String,
    enum: ['borrowed', 'returned'],
    default: 'borrowed'
  }
}, {
  timestamps: true
});

// Index for efficient queries
borrowSchema.index({ userId: 1, bookId: 1 });
borrowSchema.index({ userId: 1, status: 1 });

// Virtual for calculating days borrowed
borrowSchema.virtual('daysBorrowed').get(function() {
  if (this.returnDate) {
    return Math.ceil((this.returnDate - this.borrowDate) / (1000 * 60 * 60 * 24));
  }
  return Math.ceil((Date.now() - this.borrowDate) / (1000 * 60 * 60 * 24));
});

// Ensure virtual fields are serialized
borrowSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Borrow', borrowSchema);
