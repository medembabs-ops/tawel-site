// Tawel Style — delivery by state. Fees live in site_content as
// 'shop.delivery', e.g. {"Lagos": 3000}. A state without a fee is one we
// don't deliver to. While no state has a fee, delivery is free everywhere.
const NIGERIAN_STATES = ['Abia', 'Abuja (FCT)', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'];

function parseDeliveryFees(value) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(value) || {}).filter(([state, fee]) => NIGERIAN_STATES.includes(state) && Number.isFinite(fee) && fee >= 0));
  } catch {
    return {};
  }
}
