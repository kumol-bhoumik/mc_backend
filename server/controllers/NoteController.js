const Note = require("../models/Note");
const { error, success } = require("../utils/httpresponse");

class NoteController {
    async createNote(req, res, next){
        try{
            let user = req.user;
            let newNote = new Note(req.body);
            newNote.id = newNote._id;
            newNote.created_by = user.id;
            let note = await newNote.save();
            return success(res, "Note created", note, 201);
        } catch(err){
            return error(res, err);
        }
    }

    async updateNote(req, res, next) {
        try{
            let id = req.params.id;
            let modifiedData = {...req.body};
            modifiedData.updated_by = req.user.id;
            let note = await Note.findOneAndUpdate({id: id}, modifiedData, {new: true});
            return success(res, "Note modified", note);
        } catch(err){
            return error(res, err);
        }
    }

    async getNoteById(req, res, next) {
        try{
            let id = req.params.id;
            let note = await Note.findOne({id: id}).lean();
            return success(res, "Note Fetched", note);
        } catch(err){
            return error(res, err);
        }
    }

    async getAllNotes(req, res, next) {
        try{
            let query = {};
            let org_id = req.query.org_id;
            if(org_id) query.org_id = org_id;
            let note = await Note.find(query).sort({_id: -1}).lean();
            return success(res, "Note Fetched", note);
        } catch(err){
            return error(res, err);
        }
    }

    async deleteNote(req, res, next) {
        try{
            let id = req.params.id;
            await Note.deleteOne({id: id});
            return success(res, "Note deleted");
        } catch(err){
            return error(res, err);
        }
    }

    async organizationNote(req, res, next) {
        try{
            let query = {};
            let org_id = req.query.org_id;
            if(org_id) query.org_id = org_id;
            let note = await Note.find(query).lean();
            return success(res, "Note fetched", note);
        } catch(err){
            return error(res, err);
        }
    }
}

module.exports = new NoteController();