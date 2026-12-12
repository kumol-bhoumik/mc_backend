const Statement = require("../models/Statement");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Saving = require("../models/Saving");
const User = require("../models/User");
const TERM = 12;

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
            let { start, end } = monthRange(date);
            const [byType, inst, loanAgg, loans] = await Promise.all([
                Saving.aggregate([
                    { $match: { org_id: orgId, date: { $gte: start, $lt: end } } },
                    { $group: { _id: "$saving_type", total: { $sum: "$amount" } } },
                ]),
                Installment.aggregate([
                    { $match: { org_id: orgId, date: { $gte: start, $lt: end } } },
                    { $group: { _id: null, total: { $sum: "$amount" } } },
                ]),
                Loan.aggregate([
                    { $match: { org: orgId, applied: { $gte: start, $lt: end } } },
                    { $group: { _id: null, total: { $sum: "$amount" } } },
                ]),
                Loan.aggregate([
                    { $match: { org: orgId } }
                ])
            ]);

            const lastMonth = moment(date).subtract(1, "month").format("YYYY-MM-DD");
            let lastDate = monthRange(lastMonth);
            const lastMonthStatement = await Statement.findOne({org_id: orgId, date:{$gte: lastDate.start, $lte: lastDate.end}});
            const pick = (type) => byType.find((r) => r._id === type)?.total || 0;

            const isExist = await Statement.findOne({date:{$gte: start, $lte: end}, org_id: orgId});
            let installment = inst[0]?.total || 0;
            let savings = pick("member_saving");
            let prev_holding = lastMonthStatement?.holding || 0;
            let total_loan = loanAgg[0]?.total || 0;
            let total = installment + savings + prev_holding;
            let {outstanding, paid} = loans.reduce(
                    (a, l) => {
                        const c = calc(l);
                        a.paid += c.paid;
                        if (l.status === 'running') {
                            a.outstanding += c.inst;
                        }
                        return a;
                    },
                    { outstanding: 0, paid: 0 }
                );
            let data = {
                installment,
                savings,
                prev_holding,
                total_loan,
                total,
                holding: total - total_loan,
                org_id: orgId,
                created_by: req?.user?.id || "",
                expected_saving: lastMonthStatement?.expected_saving + 1000,
                next_outstanding: outstanding,
                date: moment(start).add(9, "days").format("YYYY-MM-DD")
            };
            if(isExist){
                await Statement.findOneAndUpdate({id: isExist.id}, data);
            } else {
                let newStatement = new Statement(data);
                newStatement.id = newStatement._id;
                await newStatement.save();
            }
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
            let statements = await Statement.countDocuments({org_id: orgId});
            let { start, end } = monthRange(moment().format("YYYY-MM-DD")); 
            let [members, saving, instalment, loan, loans, lastStatement] = await Promise.all([
                User.aggregate([
                    { $match: { "org.org_id": orgId } },
                    { $group: { _id: null, members: { $sum: 1 }, savings: { $sum: "$savings" } } },
                ]),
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
                ])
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
                        a.runningAmount += c.paid<l.amount ? l.amount - c.paid : 0;
                        a.disbursed += l.amount;
                        a.collected += c.paid;
                        a.receivable += c.mat
                        a.cProfit += (c.mProfit * l.paidCount);
                        a.rProfit += (c.mProfit * (12 - l.paidCount))
                    }
                    if (l.status === 'pending' || l.status === 'approved') {
                        a.requested += 1;
                        a.requestedAmount += l.amount;
                    }
                    if(l.status === 'completed'){
                        // a.cProfit += c.inst * 2;
                        a.total += 1;
                        a.profit += c.profit;
                    }
                    return a;
                    },
                    { paid: 0, outstanding: 0, running: 0, requested: 0, totalOutstanding: 0, requestedAmount: 0, runningAmount: 0, disbursed: 0, profit: 0, collected: 0, receivable: 0, rProfit: 0, cProfit: 0, total: 0}
                );
                let latestStatement = moment().day() > 10 ? lastStatement[0] : lastStatement[1];
            let statement = {
                statements,
                receivedSaving: saving[0]?.quantity,
                savingAmount: saving[0]?.total,
                collectionQuantity: instalment[0]?.quantity,
                collectionAmount: instalment[0]?.total,
                disburseLoan: loan[0]?.quantity,
                loanAmount: loan[0]?.total,
                paid: data.paid,
                outstanding: latestStatement?.next_outstanding || 0,
                nextDisbursable: latestStatement?.next_outstanding || 0 + latestStatement?.holding || 0 + 10000,
                due: lastStatement[1]?.next_outstanding || 0 - instalment[0]?.total || 0,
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
                holding: latestStatement?.holding || 0
            };

            return success(res, "success", statement);
        } catch(err){
            return error(res, err);
        }
    }
}

module.exports = new StatementController();