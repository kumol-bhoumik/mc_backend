const Loan = require('../models/Loan');
const moment = require('moment');
const { success, error, notFound, badRequest } = require('../utils/httpresponse');
const InstallmentService = require('../services/InstallmentService');
const StatementService = require('../services/StatementService');

class LoanController {
    // Create a new loan
    async createLoan(req, res) {
        try {
            const { loan_id, id, name, nid, address, occupation, purpose, amount, applied, phone, rate, startDate, status, guarantor, gPhone, gNid, relation, org } = req.body;
            let existingLoan = await Loan.findOne({ $or: [{ id: loan_id }, { loan_id: loan_id }] });
            const base = moment(applied, 'YYYY-MM-DD').date(5).format('YYYY-MM-DD');
            if (existingLoan) {
                // let modified = await Loan.updateOne({ $or: [{ id: loan_id }, { loan_id: loan_id }] }, {
                //     name,
                //     id: id,
                //     loan_id: loan_id,
                //     nid,
                //     address,
                //     occupation,
                //     purpose,
                //     amount,
                //     applied,
                //     base,
                //     name,
                //     phone,
                //     rate,
                //     startDate,
                //     status,
                //     paidCount: 0, 
                //     guarantor,
                //     gPhone,
                //     gNid,
                //     relation,
                //     org
                // });
                // const savedLoan = await Loan.findOne({ loan_id: loan_id }).lean();
                return badRequest(res, existingLoan, 'loan already exists');
            }
            const lastLoan = await Loan.find({}).sort({ loan_id: -1 }).limit(1);
            const newId = lastLoan.length > 0 ? `L-${parseInt(lastLoan[0].loan_id.split('-')[1]) + 1}` : 'L-1001';
            const newRequestedLoan = new Loan({
                id: `L-${Date.now()}`,
                loan_id: newId,
                name,
                nid,
                address,
                occupation,
                purpose,
                amount,
                applied,
                base,
                name,
                phone,
                rate,
                startDate,
                status,
                paidCount: 0, 
                guarantor,
                gPhone,
                gNid,
                relation,
                org
            });

            const savedLoan = await newRequestedLoan.save();
            return success(res, 'Loan created successfully', savedLoan, 201);
        } catch (err) {
            console.error('Error creating loan:', err);
            return error(res, err, 'Internal server error');
        }
    }

    // Update an existing loan
    async updateLoan(req, res) {
        try {
            const { id } = req.params;
            const updateData = req.body;
            const updatedLoan = await Loan.findOneAndUpdate({$or: [{id: id}, {loan_id: id}]}, updateData, { new: true });
            if (!updatedLoan) {
                return notFound(res, 'Loan not found');
            }
            if(updateData.status === 'running' && updatedLoan.paidCount === 0){
                await StatementService.generateStatement(updatedLoan.applied, updatedLoan.org, req.user);
            }
            if(updateData.paidCount){
                await InstallmentService.createInstallment({
                    date: moment().format("YYYY-MM-DD"),
                    loan_id: updatedLoan.loan_id,
                    org_id: updatedLoan.org,
                    amount: updatedLoan.amount/10
                });
                await StatementService.generateStatement(moment().format("YYYY-MM-DD"), updatedLoan.org, req.user);
            }
            return success(res, 'Loan updated successfully', updatedLoan);
        } catch (err) {
            console.error('Error updating loan:', err);
            return error(res, 'Internal server error', err);
        }
    }

    async getLoanById(req, res) {
        try {
            const { id } = req.params;
            const loan = await Loan.findById(id);
            if (!loan) {
                return notFound(res, 'Loan not found');

            }
            return success(res, 'Loan retrieved successfully', loan);
        } catch (err) {
            console.error('Error retrieving loan:', err);
            return error(res, err, 'Internal server error');
        }
    }

    async getAllLoans(req, res) {
        try {
            let { status, page, limit, org } = req.query;
            const skip = (page - 1) * limit;
            const query = status ? { status } : {};
            if(org) query.org = org;
            let aggregationPipeLine = [{
                $match: query
            },{
                $lookup: {
                    from: "users",
                    let: { guarantor : "$guarantor"},
                    pipeline: [
                        {
                            $match: {
                                $expr:{
                                    $eq:["$id", "$$guarantor"]
                                }
                            }
                        }
                        ],
                        as: "gr"
                    }
            },{
                $project: {
                    "org" : 1,
                "id" : 1,
                "loan_id" : 1,
                "name" : 1,
                "phone" : 1,
                "nid" : 1,
                "address" : 1,
                "occupation" : 1,
                "purpose" : 1,
                "amount" : 1,
                "rate" : 1,
                "applied" : 1,
                "startDate" : 1,
                "base": 1,
                "status" : 1,
                "paidCount" : 1,
                "guarantor" : { $ifNull: [{ $first: "$gr.name" }, ""]},
                "gPhone" : { $ifNull: [{ $first: "$gr.phone" }, 0]},
                "gNid" : "",
                "relation" : "",
                }
            }];
            if(skip && limit){
                aggregationPipeLine.push({
                    $skip: skip
                });
                aggregationPipeLine.push({
                    $limit: parseInt(limit)
                })
            }
            const loanList = await Loan.aggregate(aggregationPipeLine)
            const loans = loanList.map(loan => {
                let modifiedLoan = {...loan, due: 0};
                if(loan.status === "running"){
                    let baseDate = moment(loan.base, "YYYY-MM-DD");
                    let currentDate = moment();
                    let monthsPassed = currentDate.diff(baseDate, 'months');
                    modifiedLoan.due = (monthsPassed - loan.paidCount) * (loan.amount / 10);
                }
                return modifiedLoan;
            });
            // const loans = await Loan.find(query).skip(skip).limit(parseInt(limit));
            const totalLoans = await Loan.countDocuments( query );
            const totalPages = Math.ceil(totalLoans / limit);
            return success(res, 'Loans retrieved successfully', loans, 200, { page: parseInt(page), limit: parseInt(limit), total: totalLoans, totalPages });
        } catch (err) {
            console.error('Error retrieving loans:', err);
            return error(res, err, 'Internal server error');
        }
    }

    async deleteLoan(req, res) {
        try {
            const { id } = req.params;
            const deletedLoan = await Loan.findOneAndDelete({loan_id: id});
            if (!deletedLoan) {
                return notFound(res, 'Loan not found');
            }
            return success(res, 'Loan deleted successfully', deletedLoan);
        } catch (err) {
            console.error('Error deleting loan:', err);
            return error(res, err, 'Internal server error');
        }
    }
}

module.exports = new LoanController();