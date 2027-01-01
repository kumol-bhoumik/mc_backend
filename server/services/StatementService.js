const Statement = require("../models/Statement");
const Saving = require("../models/Saving");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const TERM = 12;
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

class StatementService {

  async getStatementsByOrgId(orgId) {
    return await Statement.find({ org_id: orgId });
  }

  async generateStatement(date, orgId, user) {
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
        installment: installment || 0,
        savings : savings || 0,
        prev_holding : prev_holding || 0,
        total_loan: total_loan || 0,
        total : total ? total : 0,
        holding: total && total_loan ? total - total_loan : 0,
        org_id: orgId,
        created_by: user?.id || "",
        expected_saving: lastMonthStatement ? lastMonthStatement?.expected_saving + 1000 : 0,
        next_outstanding: outstanding || 0,
        date: moment(start).add(9, "days").format("YYYY-MM-DD")
    };
    if(isExist){
        await Statement.findOneAndUpdate({id: isExist.id}, data);
    } else {
        let newStatement = new Statement(data);
        newStatement.id = newStatement._id;
        await newStatement.save();
    }
    return data;
  }

  async getLastTwoStatementsByOrgId(orgId) {
    return await Statement.find({ org_id: orgId }).sort({ date: -1 }).limit(2);
  }
}

module.exports = new StatementService();