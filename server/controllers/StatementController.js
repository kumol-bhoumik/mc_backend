const Statement = require("../models/Statement");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Saving = require("../models/Saving");
const User = require("../models/User");
const TERM = 12;

const StatementService = require("../services/StatementService");

const { success, error } = require("../utils/httpresponse");
const moment = require("moment-timezone");

const monthRange = (date)=>{
        let start = moment(date).startOf("month").format('YYYY-MM-DD')
        let end = moment(date).endOf("month").format('YYYY-MM-DD')
        return {start, end}
    }

const calc = (l) => {
  const mat = l.amount * (1 + l.rate / 100);
  const inst = mat / TERM;
  const profit = mat - l.amount;
  const mProfit = profit/TERM;
  const paid = inst * l.paidCount;
  return { mat, inst, paid, rem: mat - paid, profit, mProfit };
};

class StatementController{
    async generateStatement(req, res, next){
        try{
            let date = req.query.date;
            let orgId = req.params.org_id;
            let data = await StatementService.generateStatement(date, orgId, req.user);
            return success(res, "created", data);
        } catch(err){
            return error(res, err);
        }
    }
    async getStatements(req, res, next){
        try{
            let orgId = req.params.org_id;
            let statements = await Statement.find({org_id: orgId}).sort({date: -1});
            return success(res, "success", statements);
        } catch(err){
            return error(res, err);
        }
    }

    async getQuantity(req, res, next) {
        try{
            let orgId = req.params.org_id;
            let statements = await Statement.countDocuments({org_id: orgId});
            return success(res, "success", statements);
        } catch(err){
            return error(res, err);
        }
    }

    async dashboardDetails(req, res, next) {
        try{
            let orgId = req.params.org_id;
            let { start, end } = monthRange(moment().format("YYYY-MM-DD")); 
            //const lastLoan = await ;
            //const newId = lastLoan.length > 0 ? `L-${parseInt(lastLoan[0].loan_id.split('-')[1]) + 1}` : 'L-1001';
            let [saving, instalment, loan, loans, lastStatement, lastLoan] = await Promise.all([
                Saving.aggregate([
                    { $match: { org_id: orgId, date: { $gte: start, $lt: end } } },
                    { $group: { _id: "$saving_type", total: { $sum: "$amount" } , quantity: { $sum: 1} } },
                ]),
                Installment.aggregate([
                    { $match: { org_id: orgId, date: { $gte: start, $lt: end } } },
                    { $group: { _id: null, total: { $sum: "$amount" } , quantity: { $sum: 1} } },
                ]),
                Loan.aggregate([
                    { $match: { org: orgId, applied: { $gte: start, $lt: end } } },
                    { $group: { _id: null, total: { $sum: "$amount" }, quantity: { $sum: 1} } },
                ]),
                Loan.aggregate([
                    { $match: { org: orgId } }
                ]),
                Statement.aggregate([
                    { $match: { org_id: orgId } },
                    { $sort: { date: -1 } },
                    { $limit: 2 }
                ]),
                Loan.find({}).sort({ loan_id: -1 }).limit(1)
            ])

            const data = loans.reduce(
                    (a, l) => {
                    const c = calc(l);
                    a.paid += c.paid;
                    if (l.status === 'running') {
                        a.total += 1;
                        a.outstanding += c.inst;
                        a.totalOutstanding += c.rem;
                        a.running += 1;
                        a.runningAmount += c.paid < l.amount ? l.amount - c.paid : 0;
                        a.disbursed += l.amount;
                        a.collected += c.paid;
                        a.receivable += c.mat;
                        a.cProfit += (c.mProfit * l.paidCount);
                        a.rProfit += (c.mProfit * (12 - l.paidCount));
                        a.profit += l.paidCount === 11 ? c.inst : 0;
                    }
                    if (l.status === 'pending' || l.status === 'approved') {
                        a.requested += 1;
                        a.requestedAmount += l.amount;
                    }
                    if(l.status === 'completed'){
                        // a.cProfit += c.inst * 2;x
                        a.total += 1;
                        a.profit += c.profit;
                    }
                    return a;
                    },
                    { paid: 0, outstanding: 0, running: 0, requested: 0, totalOutstanding: 0, requestedAmount: 0, runningAmount: 0, disbursed: 0, profit: 0, collected: 0, receivable: 0, rProfit: 0, cProfit: 0, total: 0}
                );
                let latestStatement = Number(moment().format("DD")) > 10 ? lastStatement[0] : lastStatement[1];
            let statement = {
                receivedSaving: saving[0]?.quantity,
                savingAmount: saving[0]?.total,
                collectionQuantity: instalment[0]?.quantity,
                collectionAmount: instalment[0]?.total,
                disburseLoan: loan[0]?.quantity,
                loanAmount: loan[0]?.total,
                paid: data.paid,
                outstanding: latestStatement?.next_outstanding || 0,
                nextDisbursable: (latestStatement?.next_outstanding || 0) + (latestStatement?.holding || 0) + 10000,
                due: (lastStatement[1]?.next_outstanding || 0) - (instalment[0]?.total || 0),
                running: data.running,
                requested: data.requested,
                totalOutstanding: data.totalOutstanding,
                requestedAmount: data.requestedAmount,
                runningAmount: data.runningAmount,
                disbursed: data.disbursed,
                profit: data.profit,
                collected: data.collected,
                receivable: data.receivable,
                cProfit: data.cProfit,
                rProfit: data.rProfit,
                total: data.total,
                holding: latestStatement?.holding || 0,
                lastLoanId: lastLoan.length > 0 ? lastLoan[0].loan_id : 'L-1000'
            };


            return success(res, "success", statement);
        } catch(err){
            return error(res, err);
        }
    }

    async getInstallments(req, res, next) {
        try{
            let statementId = req.params.statement_id;
            let statement = await Statement.findOne({id: statementId});
            const { start, end } = monthRange(statement.date);
            let installments = await Installment.aggregate([
                { $match: { org_id: statement.org_id, date: { $gte: start, $lt: end } } },
                { $lookup: { from: "loans", localField: "loan_id", foreignField: "loan_id", as: "details" } },
                {
                    $project: {
                        _id: 0,
                        date: 1,
                        amount: 1,
                        loan_id: 1,
                        user_name: { $ifNull: [{ $first: "$details.name" }, ""] },
                        loan_amount: { $ifNull: [{ $first: "$details.amount" }, 0] },
                        loan_status: { $ifNull: [{ $first: "$details.status" }, ""] },
                        loan_date: { $ifNull: [{ $first: "$details.applied" }, ""] }
                    }
                }
            ]);
            return success(res, "success", installments);
        } catch(err){
            return error(res, err);
        }
    }

    async getLoans(req, res, next) {
        try{
            let statementId = req.params.statement_id;
            let statement = await Statement.findOne({id: statementId});
            const { start, end } = monthRange(statement.date);
            let loans = await Loan.find({ applied: { $gte: start, $lt: end }}).sort({applied: 1}).select({
                    user_name: "$name", loan_id: 1, amount: 1, date: "$applied"
                });
            return success(res, "success", loans);
        } catch(err){
            return error(res, err);
        }
    }
}

module.exports = new StatementController();