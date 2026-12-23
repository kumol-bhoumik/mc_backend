const mongoose = require('mongoose');

const notesSchema = new mongoose.Schema({
    id: {
        type: String,
    },
    org_id: {
        type: String,
        required: true
    },
    title: {
        type: String
    },
    body: {
        type: String,
        required: true
    },
    pinned: {
        type: Boolean,
        default: false
    },
    createdAt: {
        type: Date,
        default: Date.now()
    },
    updatedAt: {
        type: Date,
        default: Date.now()
    },
    created_by: {
        type: String
    },
    updated_by: {
        type: String
    }
});

module.exports = mongoose.model('Note', notesSchema, "notes");


