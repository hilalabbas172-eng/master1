// server.js

const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const bcrypt = require('bcrypt');
const session = require('express-session');
const MongoStore = require('connect-mongo');

// قراءة المتغيرات من ملف .env
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;
const SESSION_SECRET = process.env.SESSION_SECRET || 'default_secret_key'; 

// استدعاء النماذج
const User = require('./models/User'); 
const Settings = require('./models/Settings'); 

// ----------------------------------------------------------------------
// 1. Middleware والتكوين
// ----------------------------------------------------------------------

// 🚨🚨 الحل المزدوج للمسارات (لضمان ظهور الصور) 🚨🚨
// هذا يخبر Express بالبحث عن أي ملف يبدأ بـ '/' في مجلد assets ثم مجلد images
app.use(express.static(path.join(__dirname, 'assets'))); 
app.use(express.static(path.join(__dirname, 'images'))); 

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// تكوين محرك القوالب (EJS)
app.set('view engine', 'ejs'); 

// تكوين نظام الجلسات (Sessions)
const sessionConfig = {
    secret: SESSION_SECRET, 
    resave: false,
    saveUninitialized: true,
    store: MongoStore.create({
        mongoUrl: MONGO_URI,
        collectionName: 'sessions',
        touchAfter: 24 * 3600 
    }),
    cookie: {
        maxAge: 1000 * 60 * 60 * 24 * 7,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production'
    }
};

app.use(session(sessionConfig));


// ----------------------------------------------------------------------
// 2. دالة الحماية (Middleware)
// ----------------------------------------------------------------------
const isAuthenticated = (req, res, next) => {
    if (!req.session.userId) {
        return res.redirect('/auth');
    }
    next();
};

const isAdmin = async (req, res, next) => {
    try {
        const user = await User.findById(req.session.userId);
        if (user && user.isAdmin) {
            next();
        } else {
            res.status(403).send('Access Denied. You are not an Admin.');
        }
    } catch (err) {
        res.status(500).send('Authentication Error.');
    }
};


// ----------------------------------------------------------------------
// 3. الاتصال بقاعدة البيانات والتشغيل
// ----------------------------------------------------------------------
function startServer() {
    app.listen(PORT, () => {
        console.log(`🚀 Master VIP Server is running on http://localhost:${PORT}`);
    });
}

if (!MONGO_URI) {
    console.warn('\n⚠️ WARNING: MONGO_URI is not defined. Running without database connection.\n');
    startServer();
} else {
    mongoose.connect(MONGO_URI)
        .then(() => {
            console.log('✅ Successfully connected to MongoDB Atlas!');
            startServer();
        })
        .catch(err => {
            console.error('❌ Failed to connect to MongoDB Atlas:', err.message);
            startServer(); 
        });
}

// ----------------------------------------------------------------------
// 4. مسارات العرض (GET Routes)
// ----------------------------------------------------------------------
app.get('/', (req, res) => {
    res.render('index');
});

app.get('/auth', (req, res) => {
    if (req.session.userId) {
        return res.redirect('/profile');
    }
    res.render('auth', { 
        message: req.query.registered ? '✅ تم التسجيل بنجاح! يمكنك الآن تسجيل الدخول.' : null 
    });
});

app.get('/vip', (req, res) => {
    res.render('vip');
});

app.get('/support', (req, res) => {
    res.render('support');
});

app.get('/profile', isAuthenticated, async (req, res) => {
    try {
        const user = await User.findById(req.session.userId);
        const settings = await Settings.findOne({ uniqueId: 1 }) || {}; 
        
        if (!user) {
            req.session.destroy();
            return res.redirect('/auth');
        }

        res.render('profile', { 
            username: user.username,
            balance: user.balance ? user.balance.toFixed(2) : '0.00', 
            vipLevel: user.vipLevel,
            depositWallet: settings.depositWallet || 'WALLET_NOT_SET' 
        });

    } catch (err) {
        console.error('Error loading profile:', err);
        res.status(500).send('حدث خطأ أثناء تحميل الملف الشخصي.');
    }
});

app.get('/referrals', isAuthenticated, (req, res) => {
    res.render('referrals');
});

app.get('/admin', isAuthenticated, isAdmin, async (req, res) => {
    const settings = await Settings.findOne({ uniqueId: 1 }) || {};
    
    let message = null;
    if (req.query.msg) {
        message = decodeURIComponent(req.query.msg);
    }
    
    res.render('admin', {
        currentWallet: settings.depositWallet || 'WALLET_NOT_SET',
        message: message
    });
});

app.get('/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).send('Could not log out.');
        }
        res.redirect('/auth');
    });
});

// ----------------------------------------------------------------------
// 5. مسارات معالجة النماذج (POST Routes)
// ----------------------------------------------------------------------
app.post('/register', async (req, res) => {
    try {
        const { username, password, referrerCode } = req.body;
        const existingUser = await User.findOne({ username });
        if (existingUser) {
            return res.status(400).send('اسم المستخدم موجود مسبقاً.');
        }

        const referralCode = Math.random().toString(36).substring(2, 8).toUpperCase();
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        let referrerId = null;
        if (referrerCode) {
            const referrerUser = await User.findOne({ referralCode: referrerCode.toUpperCase() });
            if (referrerUser) {
                referrerId = referrerUser._id;
            }
        }

        const newUser = new User({
            username,
            password: hashedPassword,
            referralCode,
            referrer: referrerId,
        });
        await newUser.save();
        
        res.redirect('/auth?registered=true'); 
    } catch (error) {
        console.error('Error during registration:', error);
        res.status(500).send('حدث خطأ في عملية التسجيل.');
    }
});

app.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(400).send('اسم المستخدم أو كلمة المرور غير صحيحة.');
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).send('اسم المستخدم أو كلمة المرور غير صحيحة.');
        }

        req.session.userId = user._id;
        req.session.isAdmin = user.isAdmin;

        res.redirect('/profile'); 
    } catch (error) {
        console.error('Error during login:', error);
        res.status(500).send('حدث خطأ في عملية تسجيل الدخول.');
    }
});

app.post('/admin/update-wallet', isAuthenticated, isAdmin, async (req, res) => {
    try {
        const { newWallet } = req.body;
        
        await Settings.findOneAndUpdate(
            { uniqueId: 1 }, 
            { $set: { depositWallet: newWallet } },
            { new: true, upsert: true } 
        );

        res.redirect('/admin?msg=Wallet%20Updated%20Successfully');
        
    } catch (error) {
        console.error('Error updating wallet:', error);
        res.status(500).send('حدث خطأ في عملية التحديث.');
    }
});