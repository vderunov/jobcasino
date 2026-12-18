// Reference data for `pnpm db:seed`. Upserted by `code`; rows never deleted, only deactivated.
// Country labels come from Intl.DisplayNames, so only codes live here.

type Labels = { en: string; uk: string };

export const professionGroups: {
  code: string;
  labels: Labels;
  children: [code: string, en: string, uk: string][];
}[] = [
  {
    code: "engineering",
    labels: { en: "Engineering", uk: "Розробка" },
    children: [
      ["frontend_engineer", "Frontend Engineer", "Frontend-розробник"],
      ["backend_engineer", "Backend Engineer", "Backend-розробник"],
      ["fullstack_engineer", "Full-stack Engineer", "Full-stack розробник"],
      ["mobile_engineer", "Mobile Engineer", "Mobile-розробник"],
      ["platform_engineer", "Platform Engineer", "Platform Engineer"],
      ["devops_engineer", "DevOps / SRE", "DevOps / SRE"],
      ["qa_engineer", "QA Engineer", "QA-інженер"],
      ["security_engineer", "Security Engineer", "Інженер з безпеки"],
      ["embedded_engineer", "Embedded Engineer", "Embedded-розробник"],
      ["game_developer", "Game Developer", "Розробник ігор"],
      ["solutions_engineer", "Solutions Engineer", "Solutions Engineer"],
      [
        "developer_advocate",
        "Developer Advocate / DevRel",
        "Developer Advocate / DevRel",
      ],
      ["engineering_manager", "Engineering Manager", "Engineering Manager"],
    ],
  },
  {
    code: "data",
    labels: { en: "Data & AI", uk: "Дані та AI" },
    children: [
      ["data_analyst", "Data Analyst", "Аналітик даних"],
      ["data_engineer", "Data Engineer", "Data Engineer"],
      ["data_scientist", "Data Scientist", "Data Scientist"],
      ["ml_engineer", "ML Engineer", "ML-інженер"],
      ["ai_engineer", "AI Engineer", "AI-інженер"],
      [
        "forward_deployed_engineer",
        "Forward Deployed Engineer",
        "Forward Deployed Engineer",
      ],
      ["mlops_engineer", "MLOps Engineer", "MLOps-інженер"],
      ["ai_research_scientist", "AI Research Scientist", "AI-дослідник"],
    ],
  },
  {
    code: "product_design",
    labels: { en: "Product & Design", uk: "Продукт і дизайн" },
    children: [
      ["product_manager", "Product Manager", "Продакт-менеджер"],
      ["ai_product_manager", "AI Product Manager", "AI Product Manager"],
      ["project_manager", "Project Manager", "Проджект-менеджер"],
      ["product_designer", "Product Designer", "Продуктовий дизайнер"],
      ["graphic_designer", "Graphic Designer", "Графічний дизайнер"],
      ["business_analyst", "Business Analyst", "Бізнес-аналітик"],
    ],
  },
  {
    code: "business",
    labels: { en: "Business", uk: "Бізнес" },
    children: [
      ["marketing_manager", "Marketing Manager", "Маркетолог"],
      ["content_writer", "Content Writer", "Копірайтер"],
      ["sales_manager", "Sales Manager", "Менеджер з продажів"],
      ["account_manager", "Account Manager", "Account Manager"],
      ["customer_support", "Customer Support", "Підтримка клієнтів"],
      ["recruiter", "Recruiter", "Рекрутер"],
      ["hr_manager", "HR Manager", "HR-менеджер"],
      ["accountant", "Accountant", "Бухгалтер"],
      ["financial_analyst", "Financial Analyst", "Фінансовий аналітик"],
      ["operations_manager", "Operations Manager", "Операційний менеджер"],
      ["lawyer", "Lawyer", "Юрист"],
    ],
  },
];

export const workplaceModes: {
  code: string;
  labels: Labels;
  requiresArea: boolean;
}[] = [
  {
    code: "worldwide_remote",
    labels: { en: "Remote, anywhere", uk: "Віддалено, звідки завгодно" },
    requiresArea: false,
  },
  {
    code: "location_restricted_remote",
    labels: {
      en: "Remote, some countries only",
      uk: "Віддалено, лише з певних країн",
    },
    requiresArea: true,
  },
  {
    code: "hybrid",
    labels: { en: "Hybrid", uk: "Гібрид" },
    requiresArea: true,
  },
  {
    code: "on_site",
    labels: { en: "On-site", uk: "В офісі" },
    requiresArea: true,
  },
];

// ISO 3166-1 alpha-2, officially assigned, minus RU and BY (product decision).
export const countryCodes = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO " +
  "JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR " +
  "MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO " +
  "RS RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV " +
  "TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

export const regions: { code: string; labels: Labels; members: string[] }[] = [
  {
    code: "EU",
    labels: { en: "European Union", uk: "Європейський Союз" },
    members:
      "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(
        " ",
      ),
  },
  {
    code: "EEA",
    labels: { en: "European Economic Area", uk: "Європейська економічна зона" },
    members:
      "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO".split(
        " ",
      ),
  },
];

// [country, code suffix, en, uk]
export const cities: [string, string, string, string][] = [
  ["UA", "KYIV", "Kyiv", "Київ"],
  ["UA", "LVIV", "Lviv", "Львів"],
  ["UA", "KHARKIV", "Kharkiv", "Харків"],
  ["UA", "ODESA", "Odesa", "Одеса"],
  ["UA", "DNIPRO", "Dnipro", "Дніпро"],
  ["UA", "IVANO_FRANKIVSK", "Ivano-Frankivsk", "Івано-Франківськ"],
  ["PL", "WARSAW", "Warsaw", "Варшава"],
  ["PL", "KRAKOW", "Kraków", "Краків"],
  ["PL", "WROCLAW", "Wrocław", "Вроцлав"],
  ["PL", "GDANSK", "Gdańsk", "Гданськ"],
  ["DE", "BERLIN", "Berlin", "Берлін"],
  ["DE", "MUNICH", "Munich", "Мюнхен"],
  ["DE", "HAMBURG", "Hamburg", "Гамбург"],
  ["GB", "LONDON", "London", "Лондон"],
  ["NL", "AMSTERDAM", "Amsterdam", "Амстердам"],
  ["FR", "PARIS", "Paris", "Париж"],
  ["ES", "MADRID", "Madrid", "Мадрид"],
  ["ES", "BARCELONA", "Barcelona", "Барселона"],
  ["PT", "LISBON", "Lisbon", "Лісабон"],
  ["CZ", "PRAGUE", "Prague", "Прага"],
  ["AT", "VIENNA", "Vienna", "Відень"],
  ["CH", "ZURICH", "Zurich", "Цюрих"],
  ["SE", "STOCKHOLM", "Stockholm", "Стокгольм"],
  ["DK", "COPENHAGEN", "Copenhagen", "Копенгаген"],
  ["IE", "DUBLIN", "Dublin", "Дублін"],
  ["EE", "TALLINN", "Tallinn", "Таллінн"],
  ["LT", "VILNIUS", "Vilnius", "Вільнюс"],
  ["LV", "RIGA", "Riga", "Рига"],
  ["RO", "BUCHAREST", "Bucharest", "Бухарест"],
  ["BG", "SOFIA", "Sofia", "Софія"],
  ["HU", "BUDAPEST", "Budapest", "Будапешт"],
  ["IT", "MILAN", "Milan", "Мілан"],
  ["US", "NEW_YORK", "New York", "Нью-Йорк"],
  ["US", "SAN_FRANCISCO", "San Francisco", "Сан-Франциско"],
  ["US", "AUSTIN", "Austin", "Остін"],
  ["CA", "TORONTO", "Toronto", "Торонто"],
  ["CA", "VANCOUVER", "Vancouver", "Ванкувер"],
  ["IL", "TEL_AVIV", "Tel Aviv", "Тель-Авів"],
  ["AE", "DUBAI", "Dubai", "Дубай"],
  ["SG", "SINGAPORE", "Singapore", "Сінгапур"],
  ["JP", "TOKYO", "Tokyo", "Токіо"],
  ["AU", "SYDNEY", "Sydney", "Сідней"],
];

export const currencies = [{ code: "USD", label: "$" }];
export const periods = [
  { code: "monthly", labels: { en: "per month", uk: "на місяць" } },
];
