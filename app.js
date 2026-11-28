// Firebase modular SDK: replace the placeholder values below with your Firebase web app config.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {
  getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, signOut
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {
  getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

// Firebase web configuration is public client configuration, not a password or service-account key.
const firebaseConfig = {
  apiKey: 'AIzaSyD18DL2G5by7XSROVr0IyQlaNu8AfUihF8',
  authDomain: 'products-management-c30.firebaseapp.com',
  projectId: 'products-management-c30',
  storageBucket: 'products-management-c30.firebasestorage.app',
  messagingSenderId: '808334832662',
  appId: '1:808334832662:web:8dba31e9178fa4314eb137'
};

window.productManagerFirebaseReady = true;
const firebaseConfigured = Object.values(firebaseConfig).every(value => !value.startsWith('YOUR_'));

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;   // max size of the original file chosen by the user
const MAX_DIMENSION = 480;                 // longest side in pixels after compression
const MAX_OUTPUT_BYTES = 120 * 1024;       // target size of the compressed image (Firestore doc limit is 1 MiB)
const LEGACY_PRODUCTS_KEY = 'product-manager-products';

// ===== Image compression: images are stored as small JPEG data URLs directly in Firestore =====
function dataUrlBytes(dataUrl) {
  return Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
}
async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('image-type');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('image-size');
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  let quality = 0.7;
  let dataUrl = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // white background for transparent PNGs
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrlBytes(dataUrl) <= MAX_OUTPUT_BYTES) break;
    if (quality > 0.45) quality -= 0.1; // lower quality first
    else scale *= 0.8;                  // then shrink dimensions
  }
  if (bitmap.close) bitmap.close();
  return dataUrl;
}

let currentUser = null;
let products = [];
let selectedFile = null;
let editImageUrl = '';
let editingId = null;
let currentLanguage = 'en';
let authBusy = false;
let signupFlowPending = false;
let signupUidToIgnore = null;
let sessionGeneration = 0;
const selectedIds = new Set();

const byId = id => document.getElementById(id);
const authShell = byId('authShell');
const productApp = byId('productApp');
const productForm = byId('productForm');
const productName = byId('productName');
const productPrice = byId('productPrice');
const productImage = byId('productImage');
const formError = byId('formError');
const previewWrap = byId('previewWrap');
const imagePreview = byId('imagePreview');
const productGrid = byId('productGrid');
const searchInput = byId('searchInput');
const authStatus = byId('authStatus');
const loginForm = byId('loginForm');
const signupForm = byId('signupForm');
const editModal = byId('editModal');
const editForm = byId('editForm');
const editName = byId('editName');
const editPrice = byId('editPrice');
const editImageInput = byId('editImage');
const editError = byId('editError');
const editPreview = byId('editPreview');
const editPreviewWrap = byId('editPreviewWrap');

const translations = {
  en: {
    title: 'Product Manager', language: 'العربية', login: 'Log in', signup: 'Sign up',
    authSubtitle: 'Sign in to access your private product space.', email: 'Email', password: 'Password',
    confirmPassword: 'Confirm password', createAccount: 'Create account', forgot: 'Forgot password?',
    loginPrompt: 'Use your email and password to continue.', strengthHint: 'Use at least 8 characters, a letter, and a number.',
    show: 'Show', hide: 'Hide', count: 'Total products', total: 'Total value', name: 'Product name',
    price: 'Price', image: 'Product image', add: 'Add Product', search: 'Search products...', list: 'Products',
    editTitle: 'Edit Product', save: 'Save Changes', preview: 'Image preview', editPreview: 'Current image',
    all: 'Download all as PDF', selected: 'Download selected as PDF', filtered: 'Download filtered as PDF',
    print: 'Print / Save as PDF', selectAll: 'Select all', deselectAll: 'Deselect all', logout: 'Log out',
    noProducts: 'No products yet.', noMatches: 'No matching products.', noExport: 'There are no products to export.',
    pdfMissing: 'PDF library unavailable. Use Print / Save as PDF.', pdfWorking: 'Preparing your PDF...',
    pdfDone: 'PDF downloaded successfully.', pdfFailed: 'Could not create the PDF. Please use Print / Save as PDF.',
    emailInvalid: 'Enter a valid email address.', passwordWeak: 'Use at least 8 characters, including a letter and a number.',
    passwordMismatch: 'Passwords do not match.', authGeneric: 'Could not sign in or create the account with those details. Please check and try again.',
    resetGeneric: 'If that email can receive a reset link, we have sent one.', resetInvalid: 'Enter a valid email address first.',
    signupSuccess: 'Account created. Please log in to continue.', networkError: 'Network error. Check your connection and try again.',
    firebaseSetupRequired: 'Firebase is not configured yet. Add your project values to firebaseConfig in app.js.',
    loading: 'Loading your products...', dataError: 'Could not load your products. Please try again.',
    requiredName: 'Product name is required.', validPrice: 'Enter a valid price greater than 0.',
    requiredImage: 'Please select a product image.', imageType: 'Please choose an image file.',
    imageLarge: 'Image exceeds the 2MB limit.', saved: 'Product saved.', deleted: 'Product deleted.',
    deleteConfirm: 'Delete this product?', importTitle: 'Local products found',
    importDescription: 'Import your existing local products into this account.',
    importButton: 'Import my existing local products', importBusy: 'Importing...', importDone: 'Local products imported.',
    importNone: 'No local products are available to import.', importFailed: 'Some products could not be imported. You can try again.',
    importTooLarge: 'A local image exceeds the 2MB limit and was skipped.',
    emailLabel: 'Signed in as'
  },
  ar: {
    title: 'إدارة المنتجات', language: 'English', login: 'تسجيل الدخول', signup: 'إنشاء حساب',
    authSubtitle: 'سجّل الدخول للوصول إلى مساحة منتجاتك الخاصة.', email: 'البريد الإلكتروني', password: 'كلمة المرور',
    confirmPassword: 'تأكيد كلمة المرور', createAccount: 'إنشاء حساب', forgot: 'هل نسيت كلمة المرور؟',
    loginPrompt: 'أدخل بريدك الإلكتروني وكلمة المرور للمتابعة.', strengthHint: 'استخدم 8 أحرف على الأقل مع حرف ورقم.',
    show: 'إظهار', hide: 'إخفاء', count: 'إجمالي المنتجات', total: 'القيمة الإجمالية', name: 'اسم المنتج',
    price: 'السعر', image: 'صورة المنتج', add: 'إضافة منتج', search: 'ابحث عن منتج...', list: 'المنتجات',
    editTitle: 'تعديل المنتج', save: 'حفظ التغييرات', preview: 'معاينة الصورة', editPreview: 'الصورة الحالية',
    all: 'تنزيل الكل PDF', selected: 'تنزيل المحدد PDF', filtered: 'تنزيل النتائج PDF',
    print: 'طباعة / حفظ PDF', selectAll: 'تحديد الكل', deselectAll: 'إلغاء تحديد الكل', logout: 'تسجيل الخروج',
    noProducts: 'لا توجد منتجات بعد.', noMatches: 'لا توجد منتجات مطابقة.', noExport: 'لا توجد منتجات للتصدير.',
    pdfMissing: 'مكتبة PDF غير متاحة. استخدم الطباعة / حفظ PDF.', pdfWorking: 'جارٍ إعداد ملف PDF...',
    pdfDone: 'تم تنزيل ملف PDF بنجاح.', pdfFailed: 'تعذر إنشاء PDF. استخدم الطباعة / حفظ PDF.',
    emailInvalid: 'أدخل بريدًا إلكترونيًا صحيحًا.', passwordWeak: 'استخدم 8 أحرف على الأقل مع حرف ورقم.',
    passwordMismatch: 'كلمتا المرور غير متطابقتين.', authGeneric: 'تعذر تسجيل الدخول أو إنشاء الحساب بهذه البيانات. تحقق منها ثم حاول مرة أخرى.',
    resetGeneric: 'إذا كان البريد قادرًا على استقبال رابط الاستعادة، فسنرسله إليه.', resetInvalid: 'أدخل بريدًا إلكترونيًا صحيحًا أولًا.',
    signupSuccess: 'تم إنشاء الحساب. سجّل الدخول للمتابعة.', networkError: 'حدث خطأ في الشبكة. تحقق من الاتصال وحاول مجددًا.',
    firebaseSetupRequired: 'لم يتم إعداد Firebase بعد. أضف بيانات مشروعك إلى firebaseConfig في app.js.',
    loading: 'جارٍ تحميل منتجاتك...', dataError: 'تعذر تحميل المنتجات. حاول مرة أخرى.',
    requiredName: 'اسم المنتج مطلوب.', validPrice: 'أدخل سعرًا صحيحًا أكبر من صفر.',
    requiredImage: 'يرجى اختيار صورة للمنتج.', imageType: 'يرجى اختيار ملف صورة.',
    imageLarge: 'حجم الصورة يتجاوز الحد الأقصى 2 ميجابايت.', saved: 'تم حفظ المنتج.', deleted: 'تم حذف المنتج.',
    deleteConfirm: 'هل تريد حذف هذا المنتج؟', importTitle: 'تم العثور على منتجات محلية',
    importDescription: 'استورد منتجاتك المحلية الحالية إلى هذا الحساب.',
    importButton: 'استيراد المنتجات المحلية', importBusy: 'جارٍ الاستيراد...', importDone: 'تم استيراد المنتجات المحلية.',
    importNone: 'لا توجد منتجات محلية للاستيراد.', importFailed: 'تعذر استيراد بعض المنتجات. يمكنك المحاولة مجددًا.',
    importTooLarge: 'تجاوزت صورة محلية حد 2 ميجابايت وتم تخطيها.',
    emailLabel: 'تم تسجيل الدخول باسم'
  }
};

function t(key) { return translations[currentLanguage][key] || translations.en[key] || key; }
function setStatus(message, kind = '') {
  authStatus.textContent = message;
  authStatus.className = `auth-status ${kind}`.trim();
}
function setFormBusy(form, busy, busyText = '') {
  form.querySelectorAll('button').forEach(button => { button.disabled = busy; });
  const submit = form.querySelector('[type="submit"]');
  if (submit) {
    if (busy) {
      submit.dataset.originalText = submit.textContent;
      submit.textContent = busyText || t('loading');
    } else if (submit.dataset.originalText) {
      submit.textContent = submit.dataset.originalText;
      delete submit.dataset.originalText;
    }
  }
}
function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()); }
function validPassword(value) { return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value); }
function friendlyAuthError(error) {
  console.error('Auth error code:', error?.code, error?.message); // for debugging in the browser console (F12)
  if (error?.code === 'auth/network-request-failed') return t('networkError');
  // Avoid account enumeration: credentials and account-existence errors share one response.
  return t('authGeneric');
}

// Switch between the two authentication forms.
function showAuthMode(mode) {
  const login = mode === 'login';
  loginForm.hidden = !login;
  signupForm.hidden = login;
  byId('showLoginBtn').classList.toggle('active', login);
  byId('showSignupBtn').classList.toggle('active', !login);
  byId('showLoginBtn').setAttribute('aria-selected', String(login));
  byId('showSignupBtn').setAttribute('aria-selected', String(!login));
  byId('authTitle').textContent = t(login ? 'login' : 'signup');
  byId('authSubtitle').textContent = t(login ? 'authSubtitle' : 'loginPrompt');
  setStatus('');
}

// Sign-up validates locally, then delegates password handling to Firebase Authentication.
signupForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (authBusy) return;
  if (!firebaseConfigured) return setStatus(t('firebaseSetupRequired'), 'error');
  const email = byId('signupEmail').value.trim();
  const password = byId('signupPassword').value;
  const confirmation = byId('confirmPassword').value;
  if (!validEmail(email)) return setStatus(t('emailInvalid'), 'error');
  if (!validPassword(password)) return setStatus(t('passwordWeak'), 'error');
  if (password !== confirmation) return setStatus(t('passwordMismatch'), 'error');

  authBusy = true;
  signupFlowPending = true;
  setFormBusy(signupForm, true, t('loading'));
  try {
    await setPersistence(auth, browserSessionPersistence);
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    signupUidToIgnore = credential.user.uid;
    await signOut(credential.user);
    signupFlowPending = false;
    showAuthMode('login');
    byId('loginEmail').value = email;
    setStatus(t('signupSuccess'), 'success');
  } catch (error) {
    setStatus(friendlyAuthError(error), 'error');
  } finally {
    signupFlowPending = false;
    authBusy = false;
    setFormBusy(signupForm, false);
  }
});

// Login uses session persistence: closing the browser session requires signing in again.
loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (authBusy) return;
  if (!firebaseConfigured) return setStatus(t('firebaseSetupRequired'), 'error');
  const email = byId('loginEmail').value.trim();
  const password = byId('loginPassword').value;
  if (!validEmail(email)) return setStatus(t('emailInvalid'), 'error');
  if (!password) return setStatus(t('authGeneric'), 'error');

  authBusy = true;
  setFormBusy(loginForm, true, t('loading'));
  try {
    await setPersistence(auth, browserSessionPersistence);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    setStatus(friendlyAuthError(error), 'error');
  } finally {
    authBusy = false;
    setFormBusy(loginForm, false);
  }
});

// Password reset response is intentionally generic so it does not disclose account existence.
byId('forgotPasswordBtn').addEventListener('click', async () => {
  const email = byId('loginEmail').value.trim();
  if (!validEmail(email)) return setStatus(t('resetInvalid'), 'error');
  const button = byId('forgotPasswordBtn');
  if (authBusy) return;
  authBusy = true;
  button.disabled = true;
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    if (error?.code === 'auth/network-request-failed') {
      authBusy = false;
      button.disabled = false;
      return setStatus(t('networkError'), 'error');
    }
  }
  setStatus(t('resetGeneric'), 'success');
  authBusy = false;
  button.disabled = false;
});

// Password visibility and live strength indicator.
document.querySelectorAll('.password-toggle').forEach(button => button.addEventListener('click', () => {
  const input = byId(button.dataset.target);
  input.type = input.type === 'password' ? 'text' : 'password';
  button.textContent = input.type === 'password' ? t('show') : t('hide');
}));
byId('signupPassword').addEventListener('input', event => {
  const value = event.target.value;
  const score = [value.length >= 8, /[A-Za-z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
  const bar = byId('passwordStrengthBar');
  bar.style.width = `${score * 25}%`;
  bar.style.background = score < 2 ? '#d92d20' : score < 4 ? '#f79009' : '#12b76a';
  byId('passwordStrengthText').textContent = value.length === 0 ? t('strengthHint') : score < 3 ? t('passwordWeak') : currentLanguage === 'en' ? 'Password strength: good' : 'قوة كلمة المرور: جيدة';
});

function showAppError(message) {
  formError.textContent = message;
  byId('exportStatus').textContent = message;
}
function userProductsRef(uid = currentUser.uid) { return collection(db, 'users', uid, 'products'); }
function productRef(id, uid = currentUser.uid) { return doc(db, 'users', uid, 'products', id); }

// Read only the current authenticated user's Firestore collection.
async function loadUserProducts(expectedSession = sessionGeneration) {
  const snapshot = await getDocs(userProductsRef());
  if (expectedSession !== sessionGeneration || !currentUser) return false;
  products = snapshot.docs.map(item => ({ id: item.id, ...item.data() }));
  selectedIds.clear();
  renderProducts();
  return true;
}

async function persistProduct(product, imageFile) {
  const ownerUid = currentUser.uid;
  const operationSession = sessionGeneration;
  const productId = product.id || doc(userProductsRef(ownerUid)).id;
  let image = product.image || '';
  if (imageFile) image = await compressImage(imageFile); // compressed Base64 JPEG
  if (!image) throw new Error('product-image');
  if (operationSession !== sessionGeneration || currentUser?.uid !== ownerUid) throw new Error('session-changed');
  const record = {
    name: product.name,
    price: Number(product.price),
    image,
    updatedAt: serverTimestamp()
  };
  if (!product.id) record.createdAt = serverTimestamp();
  await setDoc(productRef(productId, ownerUid), record, { merge: true });
  return { id: productId, ...product, ...record };
}

function validateProduct(name, priceValue, imageRequired) {
  if (!name.trim()) throw new Error('product-name');
  const price = Number(priceValue);
  if (!priceValue || !Number.isFinite(price) || price <= 0) throw new Error('product-price');
  if (imageRequired && !selectedFile) throw new Error('product-image');
  return price;
}
function productValidationMessage(error) {
  if (error.message === 'product-name') return t('requiredName');
  if (error.message === 'product-price') return t('validPrice');
  if (error.message === 'product-image') return t('requiredImage');
  if (error.message === 'image-type') return t('imageType');
  if (error.message === 'image-size') return t('imageLarge');
  return t('dataError');
}

// File selection previews use object URLs and never write image data to browser storage.
productImage.addEventListener('change', () => {
  formError.textContent = '';
  const file = productImage.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    selectedFile = null;
    formError.textContent = t('imageType');
    productImage.value = '';
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    selectedFile = null;
    formError.textContent = t('imageLarge');
    productImage.value = '';
    return;
  }
  selectedFile = file;
  imagePreview.src = URL.createObjectURL(file);
  previewWrap.classList.add('visible');
});

// Create a user's product document; the compressed image is stored inside the document itself.
productForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentUser || productForm.dataset.busy === 'true') return;
  const operationSession = sessionGeneration;
  let price;
  try {
    price = validateProduct(productName.value, productPrice.value, true);
  } catch (error) {
    formError.textContent = productValidationMessage(error);
    return;
  }
  productForm.dataset.busy = 'true';
  const submit = byId('addButton');
  submit.disabled = true;
  const original = submit.textContent;
  submit.textContent = t('loading');
  try {
    const saved = await persistProduct({ name: productName.value.trim(), price }, selectedFile);
    if (operationSession !== sessionGeneration) return;
    products.unshift(saved);
    productForm.reset();
    selectedFile = null;
    previewWrap.classList.remove('visible');
    formError.textContent = '';
    renderProducts();
    byId('exportStatus').textContent = t('saved');
  } catch (error) {
    formError.textContent = productValidationMessage(error);
  } finally {
    productForm.dataset.busy = 'false';
    submit.disabled = false;
    submit.textContent = original;
  }
});

searchInput.addEventListener('input', renderProducts);
function getFilteredProducts() {
  const query = searchInput.value.trim().toLowerCase();
  return products.filter(product => String(product.name || '').toLowerCase().includes(query));
}

// Render only products loaded from the signed-in user's account.
function renderProducts() {
  const filtered = getFilteredProducts();
  const total = products.reduce((sum, product) => sum + Number(product.price || 0), 0);
  byId('productCount').textContent = products.length;
  byId('totalPrice').textContent = 'S.P ' + total.toFixed(2);
  if (!filtered.length) {
    productGrid.innerHTML = `<div class="empty">${products.length ? t('noMatches') : t('noProducts')}</div>`;
    updateSelectionUI();
    return;
  }
  productGrid.innerHTML = filtered.map(product => `
    <article class="product-card">
      <input class="card-check" type="checkbox" data-id="${escapeHtml(product.id)}" aria-label="${currentLanguage === 'en' ? 'Select' : 'تحديد'} ${escapeHtml(product.name)}" ${selectedIds.has(product.id) ? 'checked' : ''}>
      <img src="${escapeHtml(product.image || '')}" alt="${escapeHtml(product.name)}">
      <div class="card-content">
        <h3 class="product-name">${escapeHtml(product.name)}</h3>
        <div class="product-price">S.P ${Number(product.price).toFixed(2)}</div>
        <div class="card-actions">
          <button class="secondary-btn edit-btn" type="button" data-id="${escapeHtml(product.id)}">${currentLanguage === 'en' ? 'Edit' : 'تعديل'}</button>
          <button class="danger-btn delete-btn" type="button" data-id="${escapeHtml(product.id)}">${currentLanguage === 'en' ? 'Delete' : 'حذف'}</button>
        </div>
      </div>
    </article>`).join('');
  document.querySelectorAll('.delete-btn').forEach(button => button.addEventListener('click', () => deleteProduct(button.dataset.id)));
  document.querySelectorAll('.edit-btn').forEach(button => button.addEventListener('click', () => openEdit(button.dataset.id)));
  document.querySelectorAll('.card-check').forEach(checkbox => checkbox.addEventListener('change', () => {
    if (checkbox.checked) selectedIds.add(checkbox.dataset.id);
    else selectedIds.delete(checkbox.dataset.id);
    updateSelectionUI();
  }));
  updateSelectionUI();
}
function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value ?? '');
  return element.innerHTML;
}

function updateSelectionUI() {
  const visible = getFilteredProducts();
  const visibleSelected = visible.filter(product => selectedIds.has(product.id)).length;
  const selectedCount = products.filter(product => selectedIds.has(product.id)).length;
  byId('selectionLabel').textContent = currentLanguage === 'en'
    ? `${selectedCount} of ${products.length} selected`
    : `تم تحديد ${selectedCount} من ${products.length}`;
  byId('selectAllBtn').textContent = visible.length && visibleSelected === visible.length ? t('deselectAll') : t('selectAll');
  byId('exportSelectedBtn').disabled = selectedCount === 0;
  byId('exportFilteredBtn').hidden = searchInput.value.trim() === '';
}
byId('selectAllBtn').addEventListener('click', () => {
  const visible = getFilteredProducts();
  const deselect = visible.length > 0 && visible.every(product => selectedIds.has(product.id));
  visible.forEach(product => deselect ? selectedIds.delete(product.id) : selectedIds.add(product.id));
  document.querySelectorAll('.card-check').forEach(box => { box.checked = selectedIds.has(box.dataset.id); });
  updateSelectionUI();
});

async function deleteProduct(id) {
  if (!currentUser || !confirm(t('deleteConfirm'))) return;
  const operationSession = sessionGeneration;
  try {
    await deleteDoc(productRef(id));
    if (operationSession !== sessionGeneration) return;
    products = products.filter(item => item.id !== id);
    selectedIds.delete(id);
    renderProducts();
    byId('exportStatus').textContent = t('deleted');
  } catch (error) {
    showAppError(t('dataError'));
  }
}

// Edit product data and optionally replace the (compressed) image.
const editImageState = { file: null };
function openEdit(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  editingId = id;
  editImageUrl = product.image || '';
  editImageState.file = null;
  editName.value = product.name;
  editPrice.value = product.price;
  editImageInput.value = '';
  editError.textContent = '';
  editPreview.src = editImageUrl;
  editPreviewWrap.classList.add('visible');
  editModal.classList.add('open');
  editName.focus();
}
function closeEdit() {
  editModal.classList.remove('open');
  editingId = null;
  editImageUrl = '';
  editImageState.file = null;
}
byId('closeModal').addEventListener('click', closeEdit);
editModal.addEventListener('click', event => { if (event.target === editModal) closeEdit(); });
editImageInput.addEventListener('change', () => {
  editError.textContent = '';
  const file = editImageInput.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { editError.textContent = t('imageType'); editImageInput.value = ''; return; }
  if (file.size > MAX_IMAGE_BYTES) { editError.textContent = t('imageLarge'); editImageInput.value = ''; return; }
  editImageState.file = file;
  editPreview.src = URL.createObjectURL(file);
});
editForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentUser || !editingId || editForm.dataset.busy === 'true') return;
  const operationSession = sessionGeneration;
  let price;
  try {
    if (!editName.value.trim()) throw new Error('product-name');
    price = Number(editPrice.value);
    if (!editPrice.value || !Number.isFinite(price) || price <= 0) throw new Error('product-price');
  } catch (error) {
    editError.textContent = productValidationMessage(error);
    return;
  }
  editForm.dataset.busy = 'true';
  byId('saveEditButton').disabled = true;
  try {
    const existing = products.find(product => product.id === editingId);
    const updated = await persistProduct({ ...existing, name: editName.value.trim(), price }, editImageState.file);
    if (operationSession !== sessionGeneration) return;
    products = products.map(product => product.id === editingId ? updated : product);
    closeEdit();
    renderProducts();
  } catch (error) {
    editError.textContent = productValidationMessage(error);
  } finally {
    editForm.dataset.busy = 'false';
    byId('saveEditButton').disabled = false;
  }
});

// One-time import of legacy localStorage records, scoped to this authenticated user's account.
function readLegacyProducts() {
  try {
    const value = JSON.parse(localStorage.getItem(LEGACY_PRODUCTS_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch (error) { return []; }
}
async function updateImportBanner(user) {
  const legacy = readLegacyProducts();
  const marker = await getDoc(doc(db, 'users', user.uid, 'settings', 'legacyImport'));
  byId('importBanner').hidden = marker.exists() || legacy.length === 0;
}
byId('importButton').addEventListener('click', async () => {
  if (!currentUser || byId('importButton').disabled) return;
  const operationSession = sessionGeneration;
  const legacy = readLegacyProducts();
  if (!legacy.length) {
    byId('importDescription').textContent = t('importNone');
    return;
  }
  const button = byId('importButton');
  button.disabled = true;
  button.textContent = t('importBusy');
  let skippedLarge = false;
  try {
    for (const oldProduct of legacy) {
      if (!oldProduct?.name || !Number.isFinite(Number(oldProduct.price)) || Number(oldProduct.price) <= 0) continue;
      let imageFile = null;
      if (typeof oldProduct.image === 'string' && oldProduct.image.startsWith('data:image/')) {
        const response = await fetch(oldProduct.image);
        const blob = await response.blob();
        if (blob.size > MAX_IMAGE_BYTES) { skippedLarge = true; continue; }
        imageFile = new File([blob], 'imported-image', { type: blob.type || 'image/jpeg' });
      }
      if (!imageFile) continue;
      await persistProduct({ name: oldProduct.name, price: Number(oldProduct.price) }, imageFile);
      if (operationSession !== sessionGeneration) return;
    }
    await setDoc(doc(db, 'users', currentUser.uid, 'settings', 'legacyImport'), { completedAt: serverTimestamp() });
    await loadUserProducts();
    byId('importBanner').hidden = true;
    byId('exportStatus').textContent = skippedLarge ? t('importTooLarge') : t('importDone');
  } catch (error) {
    byId('importDescription').textContent = t('importFailed');
    button.disabled = false;
    button.textContent = t('importButton');
    return;
  }
  button.textContent = t('importButton');
  button.disabled = false;
});

// PDF export remains client-rendered; images are converted to local data URLs where CORS permits.
async function makePdfThumbnail(source) {
  if (!source) return '';
  try {
    let imageSource = source;
    if (!source.startsWith('data:')) {
      const response = await fetch(source, { mode: 'cors' });
      if (!response.ok) return '';
      imageSource = URL.createObjectURL(await response.blob());
    }
    const image = new Image();
    image.src = imageSource;
    await image.decode();
    const canvas = document.createElement('canvas');
    const ratio = Math.min(120 / image.width, 90 / image.height, 1);
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    if (imageSource.startsWith('blob:')) URL.revokeObjectURL(imageSource);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch (error) { return ''; }
}
async function exportProducts(mode, button) {
  const operationSession = sessionGeneration;
  const exportList = mode === 'all' ? [...products]
    : mode === 'selected' ? products.filter(product => selectedIds.has(product.id))
      : getFilteredProducts();
  if (!exportList.length) { byId('exportStatus').textContent = t('noExport'); return; }
  if (!window.html2canvas || !window.jspdf) { byId('exportStatus').textContent = t('pdfMissing'); return; }

  const buttons = document.querySelectorAll('.export-btn');
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = t('loading');
  buttons.forEach(item => { if (item !== button) item.disabled = true; });
  byId('exportStatus').textContent = t('pdfWorking');
  try {
    const root = byId('pdfExportRoot');
    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const chunks = [];
    for (let index = 0; index < exportList.length; index += 5) chunks.push(exportList.slice(index, index + 5));
    for (let pageIndex = 0; pageIndex < chunks.length; pageIndex++) {
      if (operationSession !== sessionGeneration) return;
      const entries = await Promise.all(chunks[pageIndex].map(async product => ({ product, thumbnail: await makePdfThumbnail(product.image) })));
      const english = currentLanguage === 'en';
      const date = new Date().toLocaleDateString(english ? 'en-CA' : 'ar-EG');
      const total = exportList.reduce((sum, product) => sum + Number(product.price), 0);
      root.innerHTML = `<section style="width:794px;height:1123px;background:#fff;color:#172219;font-family:Arial,Tahoma,sans-serif;padding:42px 46px;direction:${english ? 'ltr' : 'rtl'};box-sizing:border-box;position:relative">
        <header style="border-bottom:2px solid #172219;padding-bottom:18px;margin-bottom:18px"><div style="font-size:27px;font-weight:700">${english ? 'Products List' : 'قائمة المنتجات'}</div><div style="margin-top:7px;color:#667085">${escapeHtml(currentUser.email)} | ${date} | ${exportList.length}</div></header>
        <table style="width:100%;border-collapse:collapse;table-layout:fixed"><thead><tr><th style="width:110px;padding:10px;border-bottom:1px solid #d0d5dd"></th><th style="text-align:${english ? 'left' : 'right'};padding:10px;border-bottom:1px solid #d0d5dd">${english ? 'Product' : 'المنتج'}</th><th style="width:140px;padding:10px;border-bottom:1px solid #d0d5dd">${english ? 'Price' : 'السعر'}</th></tr></thead><tbody>${entries.map(({ product, thumbnail }) => `<tr style="break-inside:avoid"><td style="padding:10px;text-align:center;border-bottom:1px solid #e4e7ec">${thumbnail ? `<img src="${thumbnail}" style="width:86px;height:62px;object-fit:cover">` : ''}</td><td style="padding:10px;border-bottom:1px solid #e4e7ec;font-weight:700">${escapeHtml(product.name)}</td><td style="padding:10px;text-align:center;border-bottom:1px solid #e4e7ec">S.P ${Number(product.price).toFixed(2)}</td></tr>`).join('')}</tbody></table>
        ${pageIndex === chunks.length - 1 ? `<div style="margin-top:18px;border-top:2px solid #172219;padding-top:12px;text-align:${english ? 'right' : 'left'};font-size:18px;font-weight:700">${english ? 'Total price' : 'السعر الإجمالي'}: S.P ${total.toFixed(2)}</div>` : ''}
        <footer style="position:absolute;bottom:28px;left:46px;right:46px;border-top:1px solid #d0d5dd;padding-top:9px;text-align:center;color:#667085">${pageIndex + 1} / ${chunks.length}</footer></section>`;
      const canvas = await window.html2canvas(root.firstElementChild, { scale: 1.4, backgroundColor: '#fff', logging: false });
      if (pageIndex) pdf.addPage('a4', 'portrait');
      pdf.addImage(canvas.toDataURL('image/jpeg', .8), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (operationSession !== sessionGeneration) return;
    pdf.save(`products-${new Date().toISOString().slice(0, 10)}.pdf`);
    byId('exportStatus').textContent = t('pdfDone');
  } catch (error) {
    byId('exportStatus').textContent = t('pdfFailed');
  } finally {
    button.textContent = originalLabel;
    buttons.forEach(item => { item.disabled = false; });
    updateSelectionUI();
  }
}
byId('exportAllBtn').addEventListener('click', event => exportProducts('all', event.currentTarget));
byId('exportSelectedBtn').addEventListener('click', event => exportProducts('selected', event.currentTarget));
byId('exportFilteredBtn').addEventListener('click', event => exportProducts('filtered', event.currentTarget));
byId('printBtn').addEventListener('click', () => window.print());

// Clear all product data from the screen and end the Firebase session on logout.
byId('logoutButton').addEventListener('click', async () => {
  byId('logoutButton').disabled = true;
  sessionGeneration++;
  currentUser = null;
  products = [];
  selectedIds.clear();
  productGrid.replaceChildren();
  byId('productCount').textContent = '0';
  byId('totalPrice').textContent = 'S.P 0.00';
  byId('accountEmail').textContent = '';
  byId('importBanner').hidden = true;
  productApp.hidden = true;
  authShell.hidden = false;
  try { await signOut(auth); }
  finally {
    byId('logoutButton').disabled = false;
  }
});

// Shared bilingual toggle: the auth and app controls always stay synchronized.
function applyLanguage() {
  const arabic = currentLanguage === 'ar';
  const lang = translations[currentLanguage];
  document.documentElement.lang = currentLanguage;
  document.documentElement.dir = arabic ? 'rtl' : 'ltr';
  byId('languageBtn').textContent = lang.language;
  byId('authLanguageBtn').textContent = lang.language;
  byId('pageTitle').textContent = lang.title;
  byId('authTitle').textContent = loginForm.hidden ? lang.signup : lang.login;
  byId('authSubtitle').textContent = loginForm.hidden ? lang.loginPrompt : lang.authSubtitle;
  byId('showLoginBtn').textContent = lang.login;
  byId('showSignupBtn').textContent = lang.signup;
  byId('loginEmailLabel').textContent = lang.email;
  byId('signupEmailLabel').textContent = lang.email;
  byId('loginPasswordLabel').textContent = lang.password;
  byId('signupPasswordLabel').textContent = lang.password;
  byId('confirmPasswordLabel').textContent = lang.confirmPassword;
  byId('loginButton').textContent = lang.login;
  byId('signupButton').textContent = lang.createAccount;
  byId('forgotPasswordBtn').textContent = lang.forgot;
  byId('passwordStrengthText').textContent = lang.strengthHint;
  byId('countLabel').textContent = lang.count;
  byId('totalLabel').textContent = lang.total;
  byId('nameLabel').textContent = lang.name;
  byId('priceLabel').textContent = lang.price;
  byId('imageLabel').textContent = lang.image;
  byId('addButton').textContent = lang.add;
  searchInput.placeholder = lang.search;
  byId('listTitle').textContent = lang.list;
  byId('editTitle').textContent = lang.editTitle;
  byId('editNameLabel').textContent = lang.name;
  byId('editPriceLabel').textContent = lang.price;
  byId('editImageLabel').textContent = lang.image;
  byId('saveEditButton').textContent = lang.save;
  byId('previewText').textContent = lang.preview;
  byId('editPreviewText').textContent = lang.editPreview;
  byId('exportAllBtn').textContent = lang.all;
  byId('exportSelectedBtn').textContent = lang.selected;
  byId('exportFilteredBtn').textContent = lang.filtered;
  byId('printBtn').textContent = lang.print;
  byId('logoutButton').textContent = lang.logout;
  byId('importTitle').textContent = lang.importTitle;
  byId('importDescription').textContent = lang.importDescription;
  byId('importButton').textContent = lang.importButton;
  document.querySelectorAll('.password-toggle').forEach(button => {
    button.textContent = byId(button.dataset.target).type === 'password' ? lang.show : lang.hide;
  });
  renderProducts();
}
byId('languageBtn').addEventListener('click', () => { currentLanguage = currentLanguage === 'en' ? 'ar' : 'en'; applyLanguage(); });
byId('authLanguageBtn').addEventListener('click', () => { currentLanguage = currentLanguage === 'en' ? 'ar' : 'en'; applyLanguage(); });

// Auth state is the gate: no product reads occur before a verified Firebase user exists.
onAuthStateChanged(auth, async user => {
  sessionGeneration++;
  currentUser = user;
  if (!user) signupUidToIgnore = null;
  if (user && (signupFlowPending || user.uid === signupUidToIgnore)) return;
  if (!user) {
    products = [];
    selectedIds.clear();
    productGrid.replaceChildren();
    productApp.hidden = true;
    authShell.hidden = false;
    byId('accountEmail').textContent = '';
    byId('productCount').textContent = '0';
    byId('totalPrice').textContent = 'S.P 0.00';
    showAuthMode('login');
    return;
  }
  authShell.hidden = true;
  productApp.hidden = false;
  byId('accountEmail').textContent = `${t('emailLabel')}: ${user.email}`;
  byId('exportStatus').textContent = t('loading');
  const activeSession = sessionGeneration;
  try {
    await loadUserProducts(activeSession);
    if (activeSession !== sessionGeneration || currentUser?.uid !== user.uid) return;
    await updateImportBanner(user);
    if (activeSession !== sessionGeneration || currentUser?.uid !== user.uid) return;
    byId('exportStatus').textContent = '';
  } catch (error) {
    showAppError(t('dataError'));
  }
});

// Session persistence survives refreshes in this tab, but not a new browser session.
showAuthMode('login');