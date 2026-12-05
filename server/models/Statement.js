const mongoose = require('mongoose');

const statementSchema = new mongoose.Schema({
    id: {
        type: String,
    },
    date: {
        type: String
    },
    installment: Number,
    savings: Number,
    prev_holding: Number,
    total: Number,
    total_loan: Number,
    holding: Number,
    org_id: {
        type: String,
        required: true
    },
    created_by: {
        type: String
    }
}, { timestamps: true });


module.exports = mongoose.model('Statement', statementSchema, "statement");
