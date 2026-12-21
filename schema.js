// تعريف أقسام البرنامج وحقول كل قسم.
// الواجهة والخادم يبنيان الجداول والنماذج تلقائياً من هذا الملف.

const PROPERTY_TYPES = ['شقة', 'بيت', 'فيلا', 'محل تجاري', 'مكتب', 'أرض', 'مخزن', 'عمارة'];
const PURPOSES = ['إيجار', 'بيع'];
const CURRENCIES = ['دينار', 'دولار'];
const METHODS = ['نقداً', 'تحويل بنكي', 'صك', 'زين كاش', 'ماستر كارد', 'أخرى'];
// حقلي العملة وسعر الصرف (يُضافان لكل قسم فيه مبالغ)
const cur = (list = false) => [
  { name: 'currency', label: 'العملة', type: 'select', options: CURRENCIES, default: 'دينار', list },
  { name: 'exchange_rate', label: 'سعر صرف الدولار (دينار لكل 1$)', type: 'rate' },
];

const modules = {
  places: {
    label: 'المجمعات والمواقع',
    single: 'مجمع / موقع',
    icon: '📍',
    display: 'name',
    fields: [
      { name: 'name', label: 'الاسم', type: 'text', required: true, list: true },
      { name: 'place_type', label: 'النوع', type: 'select', listKey: 'place_types', options: ['مجمع سكني', 'برج سكني', 'حي سكني', 'مجمع تجاري', 'سوق', 'منطقة', 'أخرى'], default: 'مجمع سكني', list: true },
      { name: 'city', label: 'المدينة', type: 'text', list: true },
      { name: 'district', label: 'المنطقة', type: 'text', list: true },
      { name: 'developer', label: 'الشركة المطورة', type: 'text', list: true },
      { name: 'units_count', label: 'عدد الوحدات', type: 'number' },
      { name: 'location', label: 'الموقع على الخريطة', type: 'location' },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  exchange_rates: {
    label: 'أسعار الصرف',
    single: 'سعر صرف',
    icon: '💱',
    display: 'rate_date',
    fields: [
      { name: 'rate_date', label: 'التاريخ', type: 'date', required: true, list: true, default: 'today' },
      { name: 'rate', label: 'سعر 1 دولار بالدينار', type: 'number', required: true, list: true },
      { name: 'notes', label: 'ملاحظات', type: 'text', list: true },
    ],
  },

  owners: {
    label: 'الملاك',
    single: 'مالك',
    icon: '👤',
    display: 'name',
    fields: [
      { name: 'name', label: 'الاسم الكامل', type: 'text', required: true, list: true },
      { name: 'phone', label: 'رقم الهاتف', type: 'text', list: true },
      { name: 'phone2', label: 'هاتف آخر', type: 'text' },
      { name: 'national_id', label: 'رقم الهوية / البطاقة الوطنية', type: 'text', list: true },
      { name: 'address', label: 'العنوان', type: 'text', list: true },
      { name: 'bank_account', label: 'الحساب البنكي', type: 'text' },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  clients: {
    label: 'العملاء (الطرف الثاني)',
    single: 'عميل',
    icon: '🧑‍🤝‍🧑',
    display: 'name',
    fields: [
      { name: 'name', label: 'الاسم الكامل', type: 'text', required: true, list: true },
      { name: 'client_type', label: 'نوع العميل', type: 'select', options: ['مستأجر', 'مشتري', 'مستأجر ومشتري'], default: 'مستأجر', list: true },
      { name: 'phone', label: 'رقم الهاتف', type: 'text', list: true },
      { name: 'phone2', label: 'هاتف آخر', type: 'text' },
      { name: 'national_id', label: 'رقم الهوية / البطاقة الوطنية', type: 'text', list: true },
      { name: 'job', label: 'المهنة / جهة العمل', type: 'text' },
      { name: 'address', label: 'العنوان', type: 'text' },
      { name: 'guarantor', label: 'الكفيل', type: 'text' },
      { name: 'guarantor_phone', label: 'هاتف الكفيل', type: 'text' },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  properties: {
    label: 'العقارات',
    single: 'عقار',
    icon: '🏢',
    display: 'title',
    fields: [
      { name: 'code', label: 'رمز العقار', type: 'text', list: true },
      { name: 'title', label: 'اسم / وصف مختصر', type: 'text', required: true, list: true },
      { name: 'property_type', label: 'نوع العقار', type: 'select', listKey: 'property_types', options: PROPERTY_TYPES, default: 'شقة', list: true },
      { name: 'purpose', label: 'الغرض', type: 'select', options: PURPOSES, default: 'إيجار', list: true },
      { name: 'status', label: 'الحالة', type: 'select', options: ['متاح', 'مؤجر', 'مباع', 'محجوز', 'قيد الصيانة'], default: 'متاح', list: true },
      { name: 'owner_id', label: 'المالك', type: 'ref', ref: 'owners', list: true },
      { name: 'place_id', label: 'المجمع / الموقع', type: 'ref', ref: 'places', list: true },
      { name: 'city', label: 'المدينة', type: 'text', list: true },
      { name: 'district', label: 'المنطقة / الحي', type: 'text', list: true },
      { name: 'address', label: 'العنوان التفصيلي', type: 'text' },
      { name: 'area_m2', label: 'المساحة (م²)', type: 'number' },
      { name: 'rooms', label: 'عدد الغرف', type: 'number' },
      { name: 'bathrooms', label: 'عدد الحمامات', type: 'number' },
      { name: 'floor', label: 'الطابق', type: 'text' },
      { name: 'furnished', label: 'مؤثث', type: 'select', options: ['لا', 'نعم', 'جزئي'], default: 'لا' },
      ...cur(),
      { name: 'rent_price', label: 'سعر الإيجار الشهري', type: 'money', list: true },
      { name: 'sale_price', label: 'سعر البيع', type: 'money', list: true },
      { name: 'location', label: 'الموقع على الخريطة', type: 'location' },
      { name: 'video_url', label: 'رابط فيديو (يوتيوب أو غيره)', type: 'url' },
      { name: 'facebook_url', label: 'رابط بوست الفيسبوك', type: 'url', list: true },
      { name: 'description', label: 'التفاصيل', type: 'textarea' },
    ],
    media: true,
  },

  offers: {
    label: 'العروض',
    single: 'عرض',
    icon: '📣',
    display: 'title',
    fields: [
      { name: 'title', label: 'عنوان العرض', type: 'text', required: true, list: true },
      { name: 'property_id', label: 'العقار', type: 'ref', ref: 'properties', required: true, list: true },
      { name: 'offer_type', label: 'نوع العرض', type: 'select', options: PURPOSES, default: 'إيجار', list: true },
      ...cur(true),
      { name: 'price', label: 'السعر المعروض', type: 'money', required: true, list: true },
      { name: 'discount_id', label: 'الخصم المطبق', type: 'ref', ref: 'discounts', list: true },
      { name: 'start_date', label: 'بداية العرض', type: 'date', list: true },
      { name: 'end_date', label: 'نهاية العرض', type: 'date', list: true },
      { name: 'status', label: 'الحالة', type: 'select', options: ['فعال', 'منتهي', 'متوقف'], default: 'فعال', list: true },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  discounts: {
    label: 'الخصومات',
    single: 'خصم',
    icon: '🏷️',
    display: 'name',
    fields: [
      { name: 'name', label: 'اسم الخصم', type: 'text', required: true, list: true },
      { name: 'discount_type', label: 'نوع الخصم', type: 'select', options: ['نسبة مئوية', 'مبلغ ثابت'], default: 'نسبة مئوية', list: true },
      { name: 'value', label: 'القيمة', type: 'number', required: true, list: true },
      { name: 'applies_to', label: 'يطبق على', type: 'select', options: ['الإيجار', 'البيع', 'الكل'], default: 'الكل', list: true },
      { name: 'start_date', label: 'من تاريخ', type: 'date', list: true },
      { name: 'end_date', label: 'إلى تاريخ', type: 'date', list: true },
      { name: 'active', label: 'فعال', type: 'select', options: ['نعم', 'لا'], default: 'نعم', list: true },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  contracts: {
    label: 'العقود',
    single: 'عقد',
    icon: '📄',
    display: 'contract_no',
    docs: ['contract', 'invoice'],
    fields: [
      // نوع العقد يحدد الحقول اللي تطلع (showIf)
      { name: 'contract_type', label: 'نوع العقد', type: 'select', options: ['إيجار', 'بيع', 'استثمار', 'أخرى'], default: 'إيجار', required: true, list: true },
      { name: 'contract_no', label: 'رقم العقد', type: 'text', required: true, list: true },
      { name: 'subject', label: 'موضوع العقد', type: 'text', required: true, showIf: { contract_type: ['أخرى'] } },
      { name: 'property_id', label: 'العقار', type: 'ref', ref: 'properties', required: true, list: true },
      { name: 'owner_id', label: 'الطرف الأول (المالك)', type: 'ref', ref: 'owners', list: true },
      { name: 'client_id', label: 'الطرف الثاني (المستأجر / المشتري)', type: 'ref', ref: 'clients', required: true, list: true },
      { name: 'start_date', label: 'تاريخ العقد / البداية', type: 'date', required: true, list: true, default: 'today' },
      { name: 'end_date', label: 'تاريخ الانتهاء', type: 'date', required: true, list: true, showIf: { contract_type: ['إيجار', 'استثمار'] } },
      { name: 'end_date_other', label: 'تاريخ الانتهاء (إن وجد)', type: 'date', showIf: { contract_type: ['أخرى'] } },
      ...cur(true),
      { name: 'rent_amount', label: 'مبلغ الإيجار (لكل دفعة)', type: 'money', required: true, list: true, showIf: { contract_type: ['إيجار', 'استثمار'] } },
      { name: 'payment_cycle', label: 'دورة الدفع', type: 'select', options: ['شهري', 'كل 3 أشهر', 'كل 6 أشهر', 'سنوي', 'دفعة واحدة'], default: 'شهري', list: true, showIf: { contract_type: ['إيجار', 'استثمار'] } },
      { name: 'sale_price', label: 'سعر البيع', type: 'money', required: true, showIf: { contract_type: ['بيع'] } },
      { name: 'down_payment', label: 'المقدمة المدفوعة عند التوقيع', type: 'money', showIf: { contract_type: ['بيع'] } },
      { name: 'handover_date', label: 'تاريخ تسليم العقار', type: 'date', showIf: { contract_type: ['بيع'] } },
      { name: 'contract_value', label: 'قيمة العقد', type: 'money', showIf: { contract_type: ['أخرى'] } },
      { name: 'discount_id', label: 'الخصم', type: 'ref', ref: 'discounts' },
      { name: 'deposit', label: 'التأمينات', type: 'money', showIf: { contract_type: ['إيجار', 'استثمار'] } },
      { name: 'agent_id', label: 'الموظف المسؤول', type: 'ref', ref: 'users' },
      { name: 'commission', label: 'عمولة المكتب', type: 'money' },
      { name: 'status', label: 'الحالة', type: 'select', options: ['ساري', 'منتهي', 'مكتمل', 'ملغي', 'مجدد'], default: 'ساري', list: true },
      { name: 'purpose_of_use', label: 'الغرض من الاستخدام', type: 'select', options: ['سكن', 'تجاري', 'مكتب', 'مخزن', 'أخرى'], default: 'سكن', showIf: { contract_type: ['إيجار', 'استثمار'] } },
      { name: 'notes', label: 'شروط إضافية تنكتب بالعقد', type: 'textarea' },
    ],
  },

  payments: {
    label: 'وصولات القبض',
    single: 'وصل قبض',
    icon: '🧾',
    display: 'receipt_no',
    docs: ['receipt'],
    fields: [
      { name: 'receipt_no', label: 'رقم الوصل (تلقائي)', type: 'text', list: true },
      { name: 'pay_date', label: 'التاريخ', type: 'date', required: true, list: true, default: 'today' },
      { name: 'client_id', label: 'استلمنا من (العميل)', type: 'ref', ref: 'clients', list: true },
      { name: 'received_from', label: 'أو اسم الدافع', type: 'text' },
      { name: 'contract_id', label: 'عن عقد', type: 'ref', ref: 'contracts', list: true },
      { name: 'sale_id', label: 'أو عن عملية بيع', type: 'ref', ref: 'sales' },
      ...cur(true),
      { name: 'amount', label: 'المبلغ', type: 'money', required: true, list: true },
      { name: 'period', label: 'وذلك عن (البيان)', type: 'text', list: true },
      { name: 'method', label: 'طريقة الدفع', type: 'select', listKey: 'payment_methods', options: METHODS, default: 'نقداً', list: true },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  expenses: {
    label: 'سندات الصرف',
    single: 'سند صرف',
    icon: '📤',
    display: 'voucher_no',
    docs: ['voucher'],
    fields: [
      { name: 'voucher_no', label: 'رقم السند (تلقائي)', type: 'text', list: true },
      { name: 'exp_date', label: 'التاريخ', type: 'date', required: true, list: true, default: 'today' },
      { name: 'category', label: 'نوع الصرف', type: 'select', listKey: 'expense_categories', options: ['دفع للمالك', 'عمولة موظف/وسيط', 'رواتب', 'إيجار المكتب', 'إعلانات', 'صيانة', 'مصاريف إدارية', 'أخرى'], default: 'دفع للمالك', list: true },
      // الحقول اللي عليها showIf تطلع بس لأنواع الصرف المذكورة
      { name: 'owner_id', label: 'المالك', type: 'ref', ref: 'owners', list: true, showIf: { category: ['دفع للمالك'] } },
      { name: 'contract_id', label: 'عن عقد', type: 'ref', ref: 'contracts', showIf: { category: ['دفع للمالك'] } },
      { name: 'user_id', label: 'الموظف / الوسيط', type: 'ref', ref: 'users', showIf: { category: ['عمولة موظف/وسيط', 'رواتب'] } },
      { name: 'sale_id', label: 'عن عملية بيع', type: 'ref', ref: 'sales', showIf: { category: ['عمولة موظف/وسيط'] } },
      { name: 'property_id', label: 'العقار', type: 'ref', ref: 'properties', showIf: { category: ['صيانة', 'إعلانات'] } },
      { name: 'charge_to', label: 'الصيانة على حساب', type: 'select', options: ['الشركة', 'المالك', 'المستأجر'], default: 'الشركة', showIf: { category: ['صيانة'] } },
      { name: 'period', label: 'عن شهر / فترة', type: 'text', showIf: { category: ['رواتب', 'إيجار المكتب'] } },
      { name: 'paid_to', label: 'اسم المستلم', type: 'text', list: true },
      ...cur(true),
      { name: 'amount', label: 'المبلغ', type: 'money', required: true, list: true },
      { name: 'description', label: 'البيان', type: 'text', list: true },
      { name: 'method', label: 'طريقة الدفع', type: 'select', listKey: 'payment_methods', options: METHODS, default: 'نقداً' },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  sales: {
    label: 'المبيعات',
    single: 'عملية بيع',
    icon: '🤝',
    display: 'id',
    docs: ['invoice'],
    fields: [
      { name: 'property_id', label: 'العقار', type: 'ref', ref: 'properties', required: true, list: true },
      { name: 'owner_id', label: 'البائع (المالك)', type: 'ref', ref: 'owners', list: true },
      { name: 'client_id', label: 'المشتري', type: 'ref', ref: 'clients', required: true, list: true },
      { name: 'sale_date', label: 'تاريخ البيع', type: 'date', required: true, list: true },
      ...cur(true),
      { name: 'price', label: 'السعر قبل الخصم', type: 'money', required: true, list: true },
      { name: 'discount_amount', label: 'مبلغ الخصم', type: 'money', list: true },
      { name: 'final_price', label: 'السعر النهائي', type: 'money', list: true, computed: true },
      { name: 'paid_amount', label: 'المبلغ المدفوع (يتحدث من وصولات القبض)', type: 'money', list: true },
      { name: 'agent_id', label: 'الموظف / الوسيط', type: 'ref', ref: 'users', list: true },
      { name: 'commission', label: 'عمولة المكتب', type: 'money', list: true },
      { name: 'status', label: 'الحالة', type: 'select', options: ['مكتمل', 'قيد الإجراء', 'ملغي'], default: 'قيد الإجراء', list: true },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },

  commissions: {
    label: 'العمولات',
    single: 'عمولة',
    icon: '💰',
    display: 'id',
    fields: [
      { name: 'agent_id', label: 'الموظف / الوسيط', type: 'ref', ref: 'users', list: true },
      { name: 'source', label: 'المصدر', type: 'select', options: ['بيع', 'إيجار', 'أخرى'], default: 'بيع', list: true },
      { name: 'sale_id', label: 'عملية البيع', type: 'ref', ref: 'sales' },
      { name: 'contract_id', label: 'عقد الإيجار', type: 'ref', ref: 'contracts' },
      { name: 'party', label: 'تُستحق من', type: 'select', options: ['المالك', 'العميل', 'الطرفين'], default: 'الطرفين', list: true },
      ...cur(),
      { name: 'amount', label: 'المبلغ', type: 'money', required: true, list: true },
      { name: 'com_date', label: 'التاريخ', type: 'date', list: true },
      { name: 'paid', label: 'الحالة', type: 'select', options: ['غير مستلمة', 'مستلمة'], default: 'غير مستلمة', list: true },
      { name: 'notes', label: 'ملاحظات', type: 'textarea' },
    ],
  },
};

// الصلاحيات: لكل قسم (عرض، إضافة، تعديل، حذف)
const ACTIONS = { view: 'عرض', create: 'إضافة', edit: 'تعديل', delete: 'حذف' };
const PERMISSION_MODULES = { ...Object.fromEntries(Object.entries(modules).map(([k, m]) => [k, m.label])), accounts: 'الحسابات والمطابقة', documents: 'المستندات المحفوظة (PDF)', reports: 'التقارير', settings: 'الإعدادات والمستخدمين' };

module.exports = { modules, ACTIONS, PERMISSION_MODULES, CURRENCIES };
