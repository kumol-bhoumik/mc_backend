const Installment = require('../models/Installment');
class InstallmentService {
    async findInstallment(query) {
        return await Installment.findOne(query);
    }

    async createInstallment(savingData) {
        const newInstallment = new Installment(savingData);
        return await newInstallment.save();
    }

    async updateInstallment(query, updateData) {
        const saving = await Installment.findOneAndUpdate(query, updateData, { new: true });
        return saving;
    }

    async deleteInstallment(query) {
        const saving = await Installment.findOneAndDelete(query);
        return saving;
    }

    async getInstallment(query) {
        const saving = await Installment.aggregate([{
            $match: query
        },{
            $sort: {
                _id: -1
            }
        }]);
        return saving;
    }
}

module.exports = new InstallmentService();