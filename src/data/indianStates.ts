/**
 * Indian States and Union Territories list for compliant e-commerce address management.
 */
export const INDIAN_STATES: string[] = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
];

export interface PincodeLookupResult {
  city: string;
  state: string;
}

/**
 * Prefix-based Indian PIN code lookup stub to auto-fill City and State.
 * TODO (Phase 5/8): Replace this mock prefix lookup with a real India Post / serviceability API.
 */
export function lookupPincode(pincode: string): PincodeLookupResult | null {
  const clean = pincode.trim();
  if (!/^[1-9][0-9]{5}$/.test(clean)) return null;

  const prefix3 = clean.substring(0, 3);
  const prefix2 = clean.substring(0, 2);

  if (prefix3 === "403") {
    return { city: "Panaji / North Goa", state: "Goa" };
  }

  const prefixMap: Record<string, PincodeLookupResult> = {
    "11": { city: "New Delhi", state: "Delhi" },
    "12": { city: "Gurugram / Faridabad", state: "Haryana" },
    "13": { city: "Ambala / Panipat", state: "Haryana" },
    "14": { city: "Amritsar / Jalandhar", state: "Punjab" },
    "16": { city: "Chandigarh", state: "Chandigarh" },
    "17": { city: "Shimla", state: "Himachal Pradesh" },
    "18": { city: "Jammu", state: "Jammu and Kashmir" },
    "19": { city: "Srinagar", state: "Jammu and Kashmir" },
    "20": { city: "Noida / Aligarh", state: "Uttar Pradesh" },
    "21": { city: "Prayagraj", state: "Uttar Pradesh" },
    "22": { city: "Lucknow", state: "Uttar Pradesh" },
    "23": { city: "Mirzapur / Varanasi", state: "Uttar Pradesh" },
    "24": { city: "Dehradun / Haridwar", state: "Uttarakhand" },
    "25": { city: "Meerut / Muzaffarnagar", state: "Uttar Pradesh" },
    "26": { city: "Bareilly", state: "Uttar Pradesh" },
    "27": { city: "Gorakhpur", state: "Uttar Pradesh" },
    "28": { city: "Agra / Jhansi", state: "Uttar Pradesh" },
    "30": { city: "Jaipur", state: "Rajasthan" },
    "31": { city: "Udaipur", state: "Rajasthan" },
    "32": { city: "Kota", state: "Rajasthan" },
    "33": { city: "Bikaner", state: "Rajasthan" },
    "34": { city: "Jodhpur", state: "Rajasthan" },
    "36": { city: "Rajkot", state: "Gujarat" },
    "37": { city: "Bhuj / Kutch", state: "Gujarat" },
    "38": { city: "Ahmedabad / Gandhinagar", state: "Gujarat" },
    "39": { city: "Surat / Vadodara", state: "Gujarat" },
    "40": { city: "Mumbai", state: "Maharashtra" },
    "41": { city: "Pune", state: "Maharashtra" },
    "42": { city: "Nashik / Dhule", state: "Maharashtra" },
    "43": { city: "Chhatrapati Sambhajinagar", state: "Maharashtra" },
    "44": { city: "Nagpur / Amravati", state: "Maharashtra" },
    "45": { city: "Indore / Ujjain", state: "Madhya Pradesh" },
    "46": { city: "Bhopal", state: "Madhya Pradesh" },
    "47": { city: "Gwalior", state: "Madhya Pradesh" },
    "48": { city: "Jabalpur", state: "Madhya Pradesh" },
    "49": { city: "Raipur / Bilaspur", state: "Chhattisgarh" },
    "50": { city: "Hyderabad / Secunderabad", state: "Telangana" },
    "51": { city: "Tirupati / Kadapa", state: "Andhra Pradesh" },
    "52": { city: "Vijayawada / Guntur", state: "Andhra Pradesh" },
    "53": { city: "Visakhapatnam", state: "Andhra Pradesh" },
    "56": { city: "Bengaluru", state: "Karnataka" },
    "57": { city: "Mangaluru / Mysuru", state: "Karnataka" },
    "58": { city: "Hubballi-Dharwad", state: "Karnataka" },
    "59": { city: "Belagavi", state: "Karnataka" },
    "60": { city: "Chennai", state: "Tamil Nadu" },
    "61": { city: "Thanjavur / Tiruchirappalli", state: "Tamil Nadu" },
    "62": { city: "Madurai / Dindigul", state: "Tamil Nadu" },
    "63": { city: "Vellore / Salem", state: "Tamil Nadu" },
    "64": { city: "Coimbatore", state: "Tamil Nadu" },
    "67": { city: "Kozhikode / Kannur", state: "Kerala" },
    "68": { city: "Kochi / Ernakulam", state: "Kerala" },
    "69": { city: "Thiruvananthapuram", state: "Kerala" },
    "70": { city: "Kolkata", state: "West Bengal" },
    "71": { city: "Howrah / Hooghly", state: "West Bengal" },
    "72": { city: "Midnapore", state: "West Bengal" },
    "73": { city: "Siliguri / Darjeeling", state: "West Bengal" },
    "74": { city: "North 24 Parganas", state: "West Bengal" },
    "75": { city: "Bhubaneswar / Cuttack", state: "Odisha" },
    "76": { city: "Berhampur", state: "Odisha" },
    "77": { city: "Rourkela / Sambalpur", state: "Odisha" },
    "78": { city: "Guwahati", state: "Assam" },
    "79": { city: "Shillong / Imphal / Agartala", state: "Meghalaya" },
    "80": { city: "Patna", state: "Bihar" },
    "81": { city: "Bhagalpur", state: "Bihar" },
    "82": { city: "Gaya", state: "Bihar" },
    "83": { city: "Ranchi / Jamshedpur", state: "Jharkhand" },
    "84": { city: "Muzaffarpur", state: "Bihar" },
    "85": { city: "Purnia", state: "Bihar" },
  };

  return prefixMap[prefix2] || null;
}

