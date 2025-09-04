const express = require('express');
const { body, validationResult } = require('express-validator');
const Book = require('../models/Book');
const Borrow = require('../models/Borrow');
const { authenticateToken, requireLibrarian } = require('../middleware/auth');

const router = express.Router();

// @route   POST /api/borrow
// @desc    Borrow a book
// @access  Private
router.post('/', [
  authenticateToken,
  body('bookId')
    .isMongoId()
    .withMessage('Valid book ID is required')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const { bookId } = req.body;
    const userId = req.user._id;

    // Check if book exists
    const book = await Book.findById(bookId);
    if (!book) {
      return res.status(404).json({ message: 'Book not found' });
    }

    // Check if book is available
    if (book.available <= 0) {
      return res.status(400).json({ message: 'No copies available for borrowing' });
    }

    // Check if user already borrowed this book and hasn't returned it
    const existingBorrow = await Borrow.findOne({
      userId,
      bookId,
      status: 'borrowed'
    });

    if (existingBorrow) {
      return res.status(400).json({ message: 'You have already borrowed this book' });
    }

    // Create borrow record
    const borrow = new Borrow({
      userId,
      bookId,
      borrowDate: new Date(),
      status: 'borrowed'
    });

    await borrow.save();

    // Update book available count
    book.available -= 1;
    await book.save();

    // Populate the borrow record with book details
    await borrow.populate('bookId', 'title author isbn');

    res.status(201).json({
      message: 'Book borrowed successfully',
      borrow
    });
  } catch (error) {
    console.error('Borrow book error:', error);
    res.status(500).json({ message: 'Server error while borrowing book' });
  }
});

// @route   POST /api/borrow/return
// @desc    Return a borrowed book
// @access  Private
router.post('/return', [
  authenticateToken,
  body('bookId')
    .isMongoId()
    .withMessage('Valid book ID is required')
], async (req, res) => {
  try {
    // Check for validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        message: 'Validation failed', 
        errors: errors.array() 
      });
    }

    const { bookId } = req.body;
    const userId = req.user._id;

    // Find the active borrow record
    const borrow = await Borrow.findOne({
      userId,
      bookId,
      status: 'borrowed'
    });

    if (!borrow) {
      return res.status(404).json({ message: 'No active borrow record found for this book' });
    }

    // Update borrow record
    borrow.returnDate = new Date();
    borrow.status = 'returned';
    await borrow.save();

    // Update book available count
    const book = await Book.findById(bookId);
    if (book) {
      book.available += 1;
      await book.save();
    }

    // Populate the borrow record with book details
    await borrow.populate('bookId', 'title author isbn');

    res.json({
      message: 'Book returned successfully',
      borrow
    });
  } catch (error) {
    console.error('Return book error:', error);
    res.status(500).json({ message: 'Server error while returning book' });
  }
});

// @route   GET /api/borrow/my-books
// @desc    Get user's borrowed books
// @access  Private
router.get('/my-books', authenticateToken, async (req, res) => {
  try {
    const { status = 'borrowed' } = req.query;
    const userId = req.user._id;

    const borrows = await Borrow.find({ 
      userId, 
      status 
    })
    .populate('bookId', 'title author isbn')
    .sort({ borrowDate: -1 });

    res.json({ borrows });
  } catch (error) {
    console.error('Get my books error:', error);
    res.status(500).json({ message: 'Server error while fetching borrowed books' });
  }
});

// @route   GET /api/borrow/all
// @desc    Get all borrow records (Librarian only)
// @access  Private (Librarian only)
router.get('/all', [authenticateToken, requireLibrarian], async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    const borrows = await Borrow.find(query)
      .populate('userId', 'name email')
      .populate('bookId', 'title author isbn')
      .sort({ borrowDate: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Borrow.countDocuments(query);

    res.json({
      borrows,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('Get all borrows error:', error);
    res.status(500).json({ message: 'Server error while fetching borrow records' });
  }
});

// @route   GET /api/borrow/stats
// @desc    Get borrowing statistics (Librarian only)
// @access  Private (Librarian only)
router.get('/stats', [authenticateToken, requireLibrarian], async (req, res) => {
  try {
    const totalBorrows = await Borrow.countDocuments();
    const activeBorrows = await Borrow.countDocuments({ status: 'borrowed' });
    const returnedBorrows = await Borrow.countDocuments({ status: 'returned' });
    
    // Most borrowed books
    const mostBorrowed = await Borrow.aggregate([
      { $match: { status: 'borrowed' } },
      { $group: { _id: '$bookId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: 'books',
          localField: '_id',
          foreignField: '_id',
          as: 'book'
        }
      },
      { $unwind: '$book' },
      { $project: { title: '$book.title', author: '$book.author', count: 1 } }
    ]);

    res.json({
      totalBorrows,
      activeBorrows,
      returnedBorrows,
      mostBorrowed
    });
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({ message: 'Server error while fetching statistics' });
  }
});

module.exports = router;
