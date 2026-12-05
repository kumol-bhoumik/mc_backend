const Statement = require("../models/Statement");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Saving = require("../models/Saving");

const { success, error } = require("../utils/httpresponse");
const moment = require("moment-timezone");

const monthRange = (date)=>{
        let start = moment(date).startOf("month").format('YYYY-MM-DD')
        let end = moment(date).endOf("month").format('YYYY-MM-DD')
        return {start, end}
    }


class StatementController{
    async generateStatement(req, res, next){
        try{
            let date = req.query.date;
            let orgId = req.params.org_id;
            let { start, end } = monthRange(date);
            const [byType, inst, loanAgg] = await Promise.all([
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
            let data = {
                installment,
                savings,
                prev_holding,
                total_loan,
                total,
                holding: total - total_loan,
                org_id: orgId,
                created_by: req.user.id,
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
            let [saving, instalment, loan] = await Promise.all([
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
                ])])
            let statement = {
                statements,
                receivedSaving: saving[0]?.quantity,
                savingAmount: saving[0]?.total,
                collectionQuantity: instalment[0]?.quantity,
                collectionAmount: instalment[0]?.total,
                disburseLoan: loan[0]?.quantity,
                loanAmount: loan[0]?.total
            }
            return success(res, "success", statement);
        } catch(err){
            return error(res, err);
        }
    }
}

module.exports = new StatementController();