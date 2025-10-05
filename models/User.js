// models/User.js

const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
    // معلومات الدخول والتعريف
    username: {
        type: String,
        required: true,
        unique: true, // يجب أن يكون اسم المستخدم فريداً
        trim: true,
        minlength: 3
    },
    password: {
        type: String,
        required: true
    },
    // المعلومات المالية ومستوى VIP
    balance: {
        type: Number,
        default: 0.00 // يبدأ برصيد صفر
    },
    vipLevel: {
        type: Number,
        default: 0 // يبدأ بـ VIP 0 (عضو غير فعال)
    },
    // معلومات الإحالة (Referral)
    referralCode: {
        type: String,
        unique: true,
        required: true,
        uppercase: true // كود الإحالة يكون بأحرف كبيرة
    },
    referrer: {
        type: mongoose.Schema.Types.ObjectId, // ID المستخدم الذي أحاله
        ref: 'User',
        default: null
    },
    // تاريخ آخر سحب (مهم لتطبيق قيود السحب)
    lastWithdrawal: {
        type: Date,
        default: null
    },
    // هل هو مدير (Admin) أم مستخدم عادي
    isAdmin: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true // لإضافة حقلي createdAt و updatedAt
});

// تصدير النموذج لاستخدامه في باقي التطبيق
const User = mongoose.model('User', UserSchema);

module.exports = User;