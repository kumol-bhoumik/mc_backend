const express = require('express');
const router = express.Router();
const statementController = require("../../controllers/StatementController");
const AuthService = require('../../services/AuthService');
router.get('/orgs/:org_id/create', AuthService.checkAuth, statementController.generateStatement);
router.get('/orgs/:org_id/load', AuthService.checkAuth, statementController.getStatements)
router.get('/orgs/:org_id/quantity', AuthService.checkAuth, statementController.getQuantity)
module.exports = router;