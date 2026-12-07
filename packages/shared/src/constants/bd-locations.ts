export interface BdDivisionInfo {
  name: string;
  districts: string[];
}

export const BD_DIVISIONS: readonly BdDivisionInfo[] = [
  {
    name: "Dhaka",
    districts: [
      "Dhaka",
      "Gazipur",
      "Narayanganj",
      "Narsingdi",
      "Tangail",
      "Manikganj",
      "Munshiganj",
      "Faridpur",
      "Gopalganj",
      "Madaripur",
      "Rajbari",
      "Shariatpur",
      "Kishoreganj",
    ],
  },
  {
    name: "Chattogram",
    districts: [
      "Chattogram",
      "Cox's Bazar",
      "Cumilla",
      "Feni",
      "Brahmanbaria",
      "Chandpur",
      "Noakhali",
      "Lakshmipur",
      "Rangamati",
      "Bandarban",
      "Khagrachhari",
    ],
  },
  {
    name: "Rajshahi",
    districts: [
      "Rajshahi",
      "Bogura",
      "Pabna",
      "Sirajganj",
      "Natore",
      "Naogaon",
      "Chapainawabganj",
      "Joypurhat",
    ],
  },
  {
    name: "Khulna",
    districts: [
      "Khulna",
      "Jashore",
      "Satkhira",
      "Bagerhat",
      "Kushtia",
      "Jhenaidah",
      "Magura",
      "Narail",
      "Chuadanga",
      "Meherpur",
    ],
  },
  {
    name: "Sylhet",
    districts: ["Sylhet", "Moulvibazar", "Habiganj", "Sunamganj"],
  },
  {
    name: "Rangpur",
    districts: [
      "Rangpur",
      "Dinajpur",
      "Gaibandha",
      "Kurigram",
      "Lalmonirhat",
      "Nilphamari",
      "Panchagarh",
      "Thakurgaon",
    ],
  },
  {
    name: "Barishal",
    districts: [
      "Barishal",
      "Patuakhali",
      "Bhola",
      "Pirojpur",
      "Barguna",
      "Jhalokati",
    ],
  },
  {
    name: "Mymensingh",
    districts: ["Mymensingh", "Jamalpur", "Sherpur", "Netrokona"],
  },
] as const;

export const BD_DIVISION_NAMES = BD_DIVISIONS.map((d) => d.name);

export function getDistrictsByDivision(division: string): string[] {
  const match = BD_DIVISIONS.find(
    (d) => d.name.toLowerCase() === division.trim().toLowerCase(),
  );
  return match ? [...match.districts] : [];
}
