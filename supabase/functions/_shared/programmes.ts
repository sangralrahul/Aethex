/**
 * India's national programmes whose drug regimens Cadus must not state from memory.
 *
 * Until a programme has `reviewed: true` (a clinician has approved a stored source), Cadus gives
 * the official guideline link in place of a regimen (see safety.ts), and the tools that hold a
 * typed-in regimen show a "needs clinician review" notice.
 *
 * Links were found on the publishers' own sites on 31 December 2026. Whether each is the newest
 * edition has NOT been confirmed: that is the guideline registry's job (Phase 2). No imports, so
 * the Worker and the website share this file.
 */
export type ProgrammeId = "malaria" | "tb" | "hiv" | "kala-azar" | "dengue" | "snakebite" | "immunisation" | "antenatal";

export interface OfficialLink { title: string; url: string }

export interface Programme {
  id: ProgrammeId;
  name: string;
  body: string;
  links: OfficialLink[];
  /** Said first when delay is dangerous. */
  urgent?: string;
  /** Set only after a clinician has approved a stored source. */
  reviewed: boolean;
}

export const PROGRAMMES: Record<ProgrammeId, Programme> = {
  malaria: {
    id: "malaria", name: "Malaria", body: "National Center for Vector Borne Diseases Control (NCVBDC)",
    links: [
      { title: "NCVBDC: National Drug Policy on Malaria (2013)", url: "https://ncvbdc.mohfw.gov.in/Doc/Drug%20Policy%202013.pdf" },
      { title: "NCVBDC: Malaria training module for health workers (2025)", url: "https://ncvbdc.mohfw.gov.in/Doc/Malaria-Training-Module-MPHW-2025.pdf" },
    ],
    urgent: "Severe malaria (altered consciousness, convulsions, shock, breathing difficulty, repeated vomiting) is an emergency: admit or refer now.",
    reviewed: false,
  },
  tb: {
    id: "tb", name: "Tuberculosis", body: "Central TB Division (NTEP)",
    links: [
      { title: "Central TB Division: Management of Drug Resistant TB (November 2024)", url: "https://tbcindia.mohfw.gov.in/wp-content/uploads/2025/03/National-Guidelines-for-Management-of-DR-TB_27-3-2025.pdf" },
      { title: "Central TB Division: TB Preventive Treatment (2021)", url: "https://tbcindia.mohfw.gov.in/wp-content/uploads/2023/05/Guidelines-for-Programmatic-Management-of-Tuberculosis-Preventive-Treatment-in-India.pdf" },
    ],
    reviewed: false,
  },
  hiv: {
    id: "hiv", name: "HIV", body: "National AIDS Control Organisation (NACO)",
    links: [{ title: "NACO: National Guidelines for HIV Care and Treatment (2021) and later documents", url: "http://naco.gov.in/care-support-treatment" }],
    urgent: "After a possible exposure, post-exposure prophylaxis is time-critical: contact the nearest ART centre or emergency department now.",
    reviewed: false,
  },
  "kala-azar": {
    id: "kala-azar", name: "Kala-azar", body: "National Center for Vector Borne Diseases Control (NCVBDC)",
    links: [{ title: "NCVBDC: guidelines page", url: "https://ncvbdc.mohfw.gov.in/index1.php?lang=1&level=1&lid=3686&sublinkid=5899" }],
    reviewed: false,
  },
  dengue: {
    id: "dengue", name: "Dengue", body: "National Center for Vector Borne Diseases Control (NCVBDC)",
    links: [{ title: "NCVBDC: Clinical Management of Dengue Fever (2023)", url: "https://ncvbdc.mohfw.gov.in/Doc/National%20Guidelines%20for%20Clinical%20Management%20of%20Dengue%20Fever%202023.pdf" }],
    urgent: "Shock, severe bleeding, breathing difficulty or altered consciousness is an emergency: admit or refer now.",
    reviewed: false,
  },
  snakebite: {
    id: "snakebite", name: "Snakebite", body: "Ministry of Health and Family Welfare",
    links: [{ title: "MoHFW: Standard Treatment Guidelines, Management of Snake Bite (2017)", url: "https://ncdc.mohfw.gov.in/uploads/pdf/Standard-Treatment-Guidelines-for-Management-of-Snake-Bite.pdf" }],
    urgent: "Snakebite is an emergency. Do not wait for this app: move the patient to a hospital with anti-snake venom now (India: 108 or 112), and follow your hospital's protocol.",
    reviewed: false,
  },
  immunisation: {
    id: "immunisation", name: "Immunisation", body: "National Health Mission (Universal Immunization Programme)",
    links: [{ title: "NHM: National Immunization Schedule", url: "https://nhm.gov.in/New_Updates_2018/NHM_Components/Immunization/report/National_%20Immunization_Schedule.pdf" }],
    reviewed: false,
  },
  antenatal: {
    id: "antenatal", name: "Antenatal care", body: "National Health Mission (maternal health)",
    links: [{ title: "NHM: Mother and Child Protection card", url: "https://nhm.gov.in/New_Updates_2018/NHM_Components/Immunization/Guildelines_for_immunization/MCP_Card_English_version.pdf" }],
    reviewed: false,
  },
};
