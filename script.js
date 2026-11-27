// Initial products and language state
const STORAGE_KEY = 'product-manager-products';
let products = loadProducts();
let selectedImage = '';
let editImage = '';
let editingId = null;
let currentLanguage = 'en';
const selectedIds = new Set();

const productForm = document.getElementById('productForm');
const productName = document.getElementById('productName');
const productPrice = document.getElementById('productPrice');
const productImage = document.getElementById('productImage');
const formError = document.getElementById('formError');
const previewWrap = document.getElementById('previewWrap');
const imagePreview = document.getElementById('imagePreview');
const productGrid = document.getElementById('productGrid');
const searchInput = document.getElementById('searchInput');

// Load saved products from localStorage
function loadProducts() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch (error) { return []; }
}

// Save products and refresh the display
function saveProducts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
  renderProducts();
}

// Convert a selected file to Base64 and show a preview
function readImage(file, previewImage, previewWrapper, callback) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    callback('', currentLanguage === 'en' ? 'Please select an image file.' : 'يرجى اختيار ملف صورة.');
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    callback('', currentLanguage === 'en' ? 'Image exceeds the 2MB limit.' : 'حجم الصورة يتجاوز الحد الأقصى 2 ميجابايت.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    previewImage.src = reader.result;
    previewWrapper.classList.add('visible');
    callback(reader.result, '');
  };
  reader.readAsDataURL(file);
}

// Preview the image selected in the add form
productImage.addEventListener('change', () => {
  formError.textContent = '';
  readImage(productImage.files[0], imagePreview, previewWrap, (base64, error) => {
    selectedImage = base64;
    if (error) {
      formError.textContent = error;
      previewWrap.classList.remove('visible');
      productImage.value = '';
    }
  });
});

// Add a product with validation
productForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = productName.value.trim();
  const price = Number(productPrice.value);

  if (!name) {
    formError.textContent = currentLanguage === 'en' ? 'Product name is required.' : 'اسم المنتج مطلوب.';
    productName.focus();
    return;
  }
  if (!productPrice.value || !Number.isFinite(price) || price <= 0) {
    formError.textContent = currentLanguage === 'en' ? 'Enter a valid price greater than 0.' : 'أدخل سعرًا صحيحًا أكبر من صفر.';
    productPrice.focus();
    return;
  }
  if (!selectedImage) {
    formError.textContent = currentLanguage === 'en' ? 'Please select a product image.' : 'يرجى اختيار صورة للمنتج.';
    productImage.focus();
    return;
  }

  products.unshift({ id: Date.now().toString(), name, price, image: selectedImage });
  saveProducts();
  productForm.reset();
  selectedImage = '';
  previewWrap.classList.remove('visible');
  formError.textContent = '';
});

// Filter products by name
searchInput.addEventListener('input', renderProducts);

function getFilteredProducts() {
  const query = searchInput.value.trim().toLowerCase();
  return products.filter(product => product.name.toLowerCase().includes(query));
}

// Render cards and live totals
function renderProducts() {
  const filtered = getFilteredProducts();
  const total = products.reduce((sum, product) => sum + Number(product.price), 0);

  document.getElementById('productCount').textContent = products.length;
  document.getElementById('totalPrice').textContent = 'S.P ' + total.toFixed(2);

  if (filtered.length === 0) {
    productGrid.innerHTML = '<div class="empty">' + (products.length ? (currentLanguage === 'en' ? 'No matching products.' : 'لا توجد منتجات مطابقة.') : (currentLanguage === 'en' ? 'No products yet.' : 'لا توجد منتجات بعد.')) + '</div>';
    return;
  }

  productGrid.innerHTML = filtered.map(product => `
    <article class="product-card">
      <input class="card-check" type="checkbox" data-id="${product.id}" aria-label="${currentLanguage === 'en' ? 'Select' : 'تحديد'} ${escapeHtml(product.name)}" ${selectedIds.has(product.id) ? 'checked' : ''}>
      <img src="${product.image}" alt="${escapeHtml(product.name)}">
      <div class="card-content">
        <h3 class="product-name">${escapeHtml(product.name)}</h3>
        <div class="product-price">S.P ${Number(product.price).toFixed(2)}</div>
        <div class="card-actions">
          <button class="secondary-btn edit-btn" type="button" data-id="${product.id}">${currentLanguage === 'en' ? 'Edit' : 'تعديل'}</button>
          <button class="danger-btn delete-btn" type="button" data-id="${product.id}">${currentLanguage === 'en' ? 'Delete' : 'حذف'}</button>
        </div>
      </div>
    </article>
  `).join('');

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
  element.textContent = value;
  return element.innerHTML;
}

// PDF selection controls
function updateSelectionUI() {
  const visible = getFilteredProducts();
  const visibleSelected = visible.filter(product => selectedIds.has(product.id)).length;
  const selectedCount = products.filter(product => selectedIds.has(product.id)).length;
  const english = currentLanguage === 'en';
  document.getElementById('selectionLabel').textContent = english
    ? `${selectedCount} of ${products.length} selected`
    : `تم تحديد ${selectedCount} من ${products.length}`;
  document.getElementById('selectAllBtn').textContent = visible.length > 0 && visibleSelected === visible.length
    ? (english ? 'Deselect all' : 'إلغاء تحديد الكل')
    : (english ? 'Select all' : 'تحديد الكل');
  document.getElementById('exportSelectedBtn').disabled = selectedCount === 0;
  document.getElementById('exportFilteredBtn').hidden = searchInput.value.trim() === '';
}

document.getElementById('selectAllBtn').addEventListener('click', () => {
  const visible = getFilteredProducts();
  const allVisibleSelected = visible.length > 0 && visible.every(product => selectedIds.has(product.id));
  visible.forEach(product => allVisibleSelected ? selectedIds.delete(product.id) : selectedIds.add(product.id));
  document.querySelectorAll('.card-check').forEach(checkbox => {
    checkbox.checked = selectedIds.has(checkbox.dataset.id);
  });
  updateSelectionUI();
});

document.getElementById('printBtn').addEventListener('click', () => window.print());

// Compress a Base64 image before adding it to the PDF render surface
async function makePdfThumbnail(dataUrl) {
  if (!dataUrl) return '';
  return new Promise(resolve => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      const maxWidth = 120;
      const maxHeight = 90;
      const ratio = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    image.onerror = () => resolve('');
    image.src = dataUrl;
  });
}

// Generate an HTML-rendered A4 PDF in small, fixed-height page chunks
async function exportProducts(mode, button) {
  let exportList = [];
  if (mode === 'all') exportList = [...products];
  if (mode === 'selected') exportList = products.filter(product => selectedIds.has(product.id));
  if (mode === 'filtered') exportList = getFilteredProducts();

  if (exportList.length === 0) {
    document.getElementById('exportStatus').textContent = currentLanguage === 'en'
      ? 'There are no products to export.'
      : 'لا توجد منتجات للتصدير.';
    return;
  }
  if (!window.html2canvas || !window.jspdf) {
    document.getElementById('exportStatus').textContent = currentLanguage === 'en'
      ? 'PDF library unavailable. Use Print / Save as PDF.'
      : 'مكتبة PDF غير متاحة. استخدم طباعة / حفظ PDF.';
    return;
  }

  const status = document.getElementById('exportStatus');
  const exportButtons = document.querySelectorAll('.export-btn');
  const english = currentLanguage === 'en';
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = english ? 'Generating...' : 'جارٍ الإنشاء...';
  exportButtons.forEach(item => { if (item !== button) item.disabled = true; });
  status.textContent = english ? 'Preparing your PDF...' : 'جارٍ إعداد ملف PDF...';

  try {
    const root = document.getElementById('pdfExportRoot');
    root.dir = currentLanguage;
    root.innerHTML = '';
    const pdf = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const chunks = [];
    for (let index = 0; index < exportList.length; index += 5) chunks.push(exportList.slice(index, index + 5));

    for (let pageIndex = 0; pageIndex < chunks.length; pageIndex++) {
      const thumbEntries = await Promise.all(chunks[pageIndex].map(async product => ({
        product,
        thumbnail: await makePdfThumbnail(product.image)
      })));
      const isLast = pageIndex === chunks.length - 1;
      const total = exportList.reduce((sum, product) => sum + Number(product.price), 0);
      const title = english ? 'Products List' : 'قائمة المنتجات';
      const dateLabel = english ? 'Export date' : 'تاريخ التصدير';
      const countLabel = english ? 'Products' : 'المنتجات';
      const nameLabel = english ? 'Product' : 'المنتج';
      const priceLabel = english ? 'Price' : 'السعر';
      const totalLabel = english ? 'Total price' : 'السعر الإجمالي';
      const date = new Date().toLocaleDateString(english ? 'en-CA' : 'ar-EG');

      root.innerHTML = `
        <section style="width:794px;height:1123px;background:#fff;color:#172219;font-family:Arial,Tahoma,sans-serif;padding:42px 46px;direction:${english ? 'ltr' : 'rtl'};box-sizing:border-box;position:relative">
          <div style="border-bottom:2px solid #172219;padding-bottom:18px;margin-bottom:22px">
            <div style="font-size:28px;font-weight:700">${title}</div>
            <div style="margin-top:8px;font-size:14px;color:#667085">${dateLabel}: ${escapeHtml(date)} &nbsp; | &nbsp; ${countLabel}: ${exportList.length}</div>
          </div>
          <table style="width:100%;border-collapse:collapse;table-layout:fixed">
            <thead><tr>
              ${english ? '' : `<th style="width:105px;text-align:center;border-bottom:1px solid #d0d5dd;padding:10px"></th>`}
              <th style="text-align:${english ? 'left' : 'right'};border-bottom:1px solid #d0d5dd;padding:10px;font-size:14px">${nameLabel}</th>
              <th style="width:130px;text-align:${english ? 'right' : 'left'};border-bottom:1px solid #d0d5dd;padding:10px;font-size:14px">${priceLabel}</th>
              ${english ? `<th style="width:105px;text-align:center;border-bottom:1px solid #d0d5dd;padding:10px"></th>` : ''}
            </tr></thead>
            <tbody>${thumbEntries.map(({ product, thumbnail }) => `
              <tr style="break-inside:avoid">
                ${english ? `<td style="width:105px;padding:12px;border-bottom:1px solid #e4e7ec;text-align:center">${thumbnail ? `<img src="${thumbnail}" style="width:88px;height:66px;object-fit:cover;border-radius:6px">` : ''}</td>` : ''}
                <td style="padding:12px;border-bottom:1px solid #e4e7ec;font-size:17px;font-weight:700">${escapeHtml(product.name)}</td>
                <td style="width:130px;padding:12px;border-bottom:1px solid #e4e7ec;text-align:${english ? 'right' : 'left'};font-size:16px">S.P ${Number(product.price).toFixed(2)}</td>
                ${english ? '' : `<td style="width:105px;padding:12px;border-bottom:1px solid #e4e7ec;text-align:center">${thumbnail ? `<img src="${thumbnail}" style="width:88px;height:66px;object-fit:cover;border-radius:6px">` : ''}</td>`}
              </tr>`).join('')}
            </tbody>
          </table>
          ${isLast ? `<div style="margin-top:18px;border-top:2px solid #172219;padding-top:14px;font-size:18px;font-weight:700;text-align:${english ? 'right' : 'left'}">${totalLabel}: S.P ${total.toFixed(2)}</div>` : ''}
          <div style="position:absolute;bottom:28px;left:46px;right:46px;border-top:1px solid #d0d5dd;padding-top:10px;text-align:center;font-size:12px;color:#667085">${pageIndex + 1} / ${chunks.length}</div>
        </section>`;

      const canvas = await window.html2canvas(root.firstElementChild, { scale: 1.5, useCORS: true, backgroundColor: '#ffffff', logging: false });
      const image = canvas.toDataURL('image/jpeg', 0.82);
      if (pageIndex > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(image, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      await new Promise(resolve => requestAnimationFrame(resolve));
    }

    const date = new Date().toISOString().slice(0, 10);
    pdf.save(`products-${date}.pdf`);
    status.textContent = english ? 'PDF downloaded successfully.' : 'تم تنزيل ملف PDF بنجاح.';
    root.innerHTML = '';
  } catch (error) {
    status.textContent = english ? 'Could not create the PDF. Please try Print / Save as PDF.' : 'تعذر إنشاء PDF. استخدم طباعة / حفظ PDF.';
  } finally {
    button.textContent = originalLabel;
    document.querySelectorAll('.export-btn').forEach(item => { item.disabled = false; });
    updateSelectionUI();
  }
}

document.getElementById('exportAllBtn').addEventListener('click', event => exportProducts('all', event.currentTarget));
document.getElementById('exportSelectedBtn').addEventListener('click', event => exportProducts('selected', event.currentTarget));
document.getElementById('exportFilteredBtn').addEventListener('click', event => exportProducts('filtered', event.currentTarget));

// Delete a product
function deleteProduct(id) {
  const confirmMessage = currentLanguage === 'en' ? 'Delete this product?' : 'هل تريد حذف هذا المنتج؟';
  if (confirm(confirmMessage)) {
    products = products.filter(product => product.id !== id);
    selectedIds.delete(id);
    saveProducts();
  }
}

// Edit modal controls
const editModal = document.getElementById('editModal');
const editForm = document.getElementById('editForm');
const editName = document.getElementById('editName');
const editPrice = document.getElementById('editPrice');
const editImageInput = document.getElementById('editImage');
const editError = document.getElementById('editError');
const editPreview = document.getElementById('editPreview');
const editPreviewWrap = document.getElementById('editPreviewWrap');

function openEdit(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  editingId = id;
  editImage = product.image;
  editName.value = product.name;
  editPrice.value = product.price;
  editImageInput.value = '';
  editError.textContent = '';
  editPreview.src = product.image;
  editPreviewWrap.classList.add('visible');
  editModal.classList.add('open');
  editName.focus();
}

function closeEdit() {
  editModal.classList.remove('open');
  editingId = null;
  editImage = '';
}

document.getElementById('closeModal').addEventListener('click', closeEdit);
editModal.addEventListener('click', event => { if (event.target === editModal) closeEdit(); });

editImageInput.addEventListener('change', () => {
  editError.textContent = '';
  readImage(editImageInput.files[0], editPreview, editPreviewWrap, (base64, error) => {
    if (error) {
      editError.textContent = error;
      editImageInput.value = '';
    } else {
      editImage = base64;
    }
  });
});

editForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = editName.value.trim();
  const price = Number(editPrice.value);
  if (!name) { editError.textContent = currentLanguage === 'en' ? 'Product name is required.' : 'اسم المنتج مطلوب.'; return; }
  if (!editPrice.value || !Number.isFinite(price) || price <= 0) { editError.textContent = currentLanguage === 'en' ? 'Enter a valid price greater than 0.' : 'أدخل سعرًا صحيحًا أكبر من صفر.'; return; }
  products = products.map(product => product.id === editingId ? { ...product, name, price, image: editImage } : product);
  saveProducts();
  closeEdit();
});

// Language toggle for English and Arabic RTL
const translations = {
  en: { title:'Product Manager', lang:'العربية', count:'Total products', total:'Total value', name:'Product name', price:'Price', image:'Product image', add:'Add Product', search:'Search products...', list:'Products', editTitle:'Edit Product', editName:'Product name', editPrice:'Price', editImage:'Product image', save:'Save Changes', preview:'Image preview', editPreview:'Current image', all:'Download all as PDF', selected:'Download selected as PDF', filtered:'Download filtered as PDF', print:'Print / Save as PDF', selectAll:'Select all', deselectAll:'Deselect all' },
  ar: { title:'إدارة المنتجات', lang:'English', count:'إجمالي المنتجات', total:'القيمة الإجمالية', name:'اسم المنتج', price:'السعر', image:'صورة المنتج', add:'إضافة منتج', search:'ابحث عن منتج...', list:'المنتجات', editTitle:'تعديل المنتج', editName:'اسم المنتج', editPrice:'السعر', editImage:'صورة المنتج', save:'حفظ التغييرات', preview:'معاينة الصورة', editPreview:'الصورة الحالية', all:'تنزيل الكل PDF', selected:'تنزيل المحدد PDF', filtered:'تنزيل النتائج PDF', print:'طباعة / حفظ PDF', selectAll:'تحديد الكل', deselectAll:'إلغاء تحديد الكل' }
};

document.getElementById('languageBtn').addEventListener('click', () => {
  currentLanguage = currentLanguage === 'en' ? 'ar' : 'en';
  const text = translations[currentLanguage];
  document.documentElement.lang = currentLanguage;
  document.documentElement.dir = currentLanguage === 'ar' ? 'rtl' : 'ltr';
  document.getElementById('pageTitle').textContent = text.title;
  document.getElementById('languageBtn').textContent = text.lang;
  document.getElementById('countLabel').textContent = text.count;
  document.getElementById('totalLabel').textContent = text.total;
  document.getElementById('nameLabel').textContent = text.name;
  document.getElementById('priceLabel').textContent = text.price;
  document.getElementById('imageLabel').textContent = text.image;
  document.getElementById('addButton').textContent = text.add;
  document.getElementById('searchInput').placeholder = text.search;
  document.getElementById('listTitle').textContent = text.list;
  document.getElementById('editTitle').textContent = text.editTitle;
  document.getElementById('editNameLabel').textContent = text.editName;
  document.getElementById('editPriceLabel').textContent = text.editPrice;
  document.getElementById('editImageLabel').textContent = text.editImage;
  document.getElementById('saveEditButton').textContent = text.save;
  document.getElementById('previewText').textContent = text.preview;
  document.getElementById('editPreviewText').textContent = text.editPreview;
  document.getElementById('exportAllBtn').textContent = text.all;
  document.getElementById('exportSelectedBtn').textContent = text.selected;
  document.getElementById('exportFilteredBtn').textContent = text.filtered;
  document.getElementById('printBtn').textContent = text.print;
  renderProducts();
});

// First render
renderProducts();
