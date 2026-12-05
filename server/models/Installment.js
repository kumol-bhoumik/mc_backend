const mongoose = require('mongoose');

const installmentSchema = new mongoose.Schema({
    id: {
        type: String,
    },
    user_id: {
        type: String
    },
    date: {
        type: String
    },
    loan_id: {
        type: String
    },
    amount: {
        type: Number
    },
    org_id: {
        type: String,
        required: true
    },
    created_by: {
        type: String
    }
}, { timestamps: true });


module.exports = mongoose.model('Installment', installmentSchema, "installments");
