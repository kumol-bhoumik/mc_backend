const express = require('express');
const router = express.Router();
const noteController = require('../../controllers/NoteController');
const AuthService = require('../../services/AuthService');
router.post('/create', AuthService.checkAuth, noteController.createNote);
router.put('/update/:id', AuthService.checkAuth, noteController.updateNote);
router.get('/fetch/:id', noteController.getNoteById);
router.get('/all', noteController.getAllNotes);
router.get('/orgs/all', noteController.organizationNote);
router.delete('/:id', AuthService.checkAuth, noteController.deleteNote);

module.exports = router;