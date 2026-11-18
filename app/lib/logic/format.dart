/// Uganda shillings with thousands separators, from the API's decimal string.
String shillings(Object? amount) {
  final whole = '$amount'.split('.').first;
  final grouped = whole.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => ',',
  );
  return 'UGX $grouped';
}

/// The number without "UGX", for tight places such as "Up to 400,000".
String shillingsBare(Object? amount) => shillings(amount).substring(4);

const _months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', //
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/// "2026-12-01" as "1 Dec", or with the year when [year] is set.
String shortDate(Object? iso, {bool year = false}) {
  final value = DateTime.tryParse('$iso');
  if (value == null) return '';
  final day = '${value.day} ${_months[value.month - 1]}';
  return year ? '$day ${value.year}' : day;
}

/// A whole-number amount from the API's decimal string, or null.
double? amountOf(Object? amount) => double.tryParse('${amount ?? ''}');
