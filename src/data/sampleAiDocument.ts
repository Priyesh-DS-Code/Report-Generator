import type { AiReportState } from '../types/aiReport';
import { escapeHtml } from '../utils/docPageEditor';

interface SampleAiLine {
  text: string;
  ai?: boolean;
  gapBefore?: boolean;
}

function buildAiPageHtml(lines: SampleAiLine[]): string {
  return lines
    .map((line) => {
      const gapClass = line.gapBefore ? ' ai-doc-line-gap' : '';
      const escaped = escapeHtml(line.text.trim());
      if (line.ai) {
        return `<p class="ai-doc-line${gapClass}"><span class="highlight-ai" data-ai-highlight="true">${escaped} </span></p>`;
      }
      return `<p class="ai-doc-line${gapClass}">${escaped}</p>`;
    })
    .join('\n');
}

const PAGE_2_LINES: SampleAiLine[] = [
  {
    text: 'COMPARATIVE STUDY OF SOIL QUALITY BASED ON PH AND ELECTRICAL CONDUCTIVITY IN DIFFERENT LAND-USE AREAS MUSKAN SHRESTHA1*, DEVESH KUMAR KASHYAP2, DR. SHILPI SHRIVASTAVA3 1*,2Post Graduated Student, Department of Chemistry Kalinga university Raipur (C.G) 3 Professor & Head of Department of chemistry Kalinga university Raipur (C.G) 1*Corresponding author: Muskan Shrestha, Department of Science, Kalinga University, Raipur, Chhattisgarh,492101 e-mail-musk24022004@gmail.com Abstract: According to the functions of soil based on its uses, a soil is important in an ecosystem for supporting plants growing in that soil as well as other abiotic components maintain the balance of nature.',
  },
  {
    text: "Soils are the foundation for life on the Earth's surface.",
    ai: true,
  },
  {
    text: 'Soil is one of the various factors important in plant growth.',
    ai: true,
  },
  {
    text: "Soil is the beginning of life and all life is contained within soil, on the earth's surface.",
    ai: true,
  },
  {
    text: 'By physico-chemical characteristics, soil fertility and quality can be observed.',
    ai: true,
  },
  {
    text: 'Soil fertility and quality are based on the environment and by humans, such as agriculture, construction and waterlogging.',
    ai: true,
  },
  {
    text: 'In this study there are four different land use soil i.e.',
    ai: true,
  },
  {
    text: 'agriculture soil(field), construction soil, garden soil, and pond soil were collected for their physico-chemical characteristics.',
    gapBefore: true,
  },
  {
    text: 'Soil sample were collected form the topsoil from 10-15 cm depth and will be analysis by parameters such as pH and electrical conductivity.',
  },
  {
    text: 'These are common parameters used to measure soil quality and fertility.',
  },
  {
    text: 'The pH of the soil indicates the acidity or basicity of the soil which impact the soil solubility and the presence of plant nutrient.',
  },
  {
    text: 'To measure the amount of soluble salts present in the soil and the effect of salts in plant growth and soil fertility will be estimated by electrical conductivity (EC).',
  },
  {
    text: 'The aim of this research is to compare and evaluate the chemical and physical properties of four different areas of soils and also to study the land use pattern that effect the soil properties.',
  },
  {
    text: 'Keywords: Soil fertility, Soil quality, Physico-chemical properties, pH, Electrical conductivity, Organic carbon, Moisture content, Land use pattern, Topsoil analysis.',
  },
  {
    text: 'Introduction: On the Earth surface soil is one of the vital natural resources, helps for ecological balance that support plant for development and sustainability.',
    ai: true,
  },
  {
    text: 'Pant can only grow when the soil is fertile and healthy, which provide essential substance and conditions which necessary for organisms.',
    ai: true,
  },
  {
    text: 'Further, soil can resolve regulation of ecological processes such as cleaning of water or nutrient cycling and can also determine microbial activity.',
    ai: true,
  },
  {
    text: "To understand the soil fertility, quality and potential of lands, it's important to the physico-chemical properties of soil.",
    ai: true,
  },
  {
    text: 'To determine the process and development of the plants there are many physico-chemical properties.',
    ai: true,
  },
  {
    text: 'The main physico-chemical properties include soil pH and electrical conductivity (EC).',
    ai: true,
  },
  {
    text: 'To define the suitability level of soil pH parameter is use to know about the acidity and alkalinity of soil, to determine the plant productivity, development and to the concentration of salts present in the soil is measured by electrical conductivity (EC).',
    ai: true,
  },
  {
    text: 'Soils is taught and it provides a good insight as to the applications of soil, its suitability and fertility.',
    ai: true,
  },
  {
    text: 'The research will be a comparison of the various types of soil and with the various land uses (agricultural, garden, pond and construction soil).',
    ai: true,
  },
  {
    text: 'The study will show the behaviour of soil in various soil regions.',
    ai: true,
  },
  {
    text: 'This will indicate the way the land management and planning.',
    ai: true,
  },
  {
    text: 'There will be proper management of soil and it will be subjected to some parameters such as pH, EC etc which will help us to know about the chemical property of various type of soil.',
    gapBefore: true,
  },
  {
    text: 'The land use which will have to be studied and the impact on the quality of soil as well as its health and how it',
    ai: true,
  },
];

const PAGE_3_LINES: SampleAiLine[] = [
  {
    text: 'should be used can.',
    ai: true,
  },
  {
    text: 'Literature review: Soil health and fertility support (two measures pH and salinity) which are represented by EC level.',
    ai: true,
  },
  {
    text: 'The nutrient types will vary as well as microorganisms and crop development will be influenced by pH level.',
    ai: true,
  },
  {
    text: 'Many pants can accommodate a neutral soil and this will reduce productivity.',
    ai: true,
  },
  {
    text: 'To determine the concentration of soil it can be indicated by EC.',
    ai: true,
  },
  {
    text: 'As the level of EC increases the higher, the seeds cannot grow and lesser production comes out.',
    ai: true,
  },
  {
    text: 'Numerous studies demonstrate the beneficial impact of agricultural practices, using both indicators that are listed.',
    ai: true,
  },
  {
    text: 'Their values can be changed depending on the conditions, as the several impact influence in soil properties.',
    ai: true,
  },
  {
    text: 'To determine the soil fertility pH and EC can be measured.',
    ai: true,
  },
  {
    text: 'Materials and Methods: 1.',
    gapBefore: true,
  },
  {
    text: 'Study Area and Soil Sample Collection: These soil samples are collected from four different zones which has different land uses, such as agriculture field, garden area, construction site and pound areas.',
  },
  {
    text: 'This soil was collected for comparative analysis of soil quality.',
  },
  {
    text: 'Soil samples are collected form depth of 0-15 cm i.e.',
  },
  {
    text: 'topsoil layer.',
  },
  {
    text: 'This sample were collected and stored in proper sealed bags to avoid contamination and brought for study.',
  },
  {
    text: 'Sample code Soil Type Sampling Depth S1 Agriculture Soil 0-15 cm S2 Garden Soil 0-15 cm S3 Construction Soil 0-15 cm S4 Pond Soil 0-15 cm Table1: Types of soil sample Figure.1: Collection of samples from different areas (Agriculture, Garden, Construction and Pond) 2.',
  },
  {
    text: 'Soil Sample Preparation: Sample of soils were collected and kept for air-dried at room temperature so that excess moisture can remove.',
  },
  {
    text: 'Unwanted particles like stones, roots, etc are removed by hands.',
  },
  {
    text: 'Then the dried soil will be grinned in fine powder with the help of mortar and pestle and strain to get fine powder and equal size particle to evaluate.',
  },
  {
    text: 'Fig.2: Stanning of soils.',
  },
  {
    text: 'Fig.3: Drying of soil samples.',
  },
  {
    text: '3. Determination of Soil pH: pH of the soil was analysed by using digital pH meter suspension method •',
  },
  {
    text: 'Procedure: o Take a clean beaker add 10gm of soil samples.',
  },
  {
    text: 'o Add 25ml of distilled water in a ratio of 1:25.',
  },
  {
    text: 'o Now the sample was stirred in a magnetic stirrer.',
  },
  {
    text: 'o Mix this mixture for 30 minutes.',
  },
  {
    text: 'o Calibrate the pH and note the readings the pH of samples Follow this process for all four different types of soil for pH analysis.',
  },
  {
    text: 'Fig.4: Digital pH meter.',
  },
  {
    text: '4. Determination of Electrical Conductivity (EC): By using conductivity meter soil EC were measured to evaluate the presence of soluble salts.',
  },
  {
    text: '• Procedure: o Take a clean beaker add 10gm of soil sample.',
  },
  {
    text: 'o Now add 25ml of distilled water in a ratio of 1:25.',
  },
  {
    text: 'o Then mix this mixture in magnetic stirrer for 30 minutes.',
  },
  {
    text: 'o Calibrate the conductivity meter and dip the EC probe in the mixture.',
  },
  {
    text: 'o Note the readings of EC in dS/m.',
  },
  {
    text: 'Follow this process for all different types of soil samples to determine salt content in the soils.',
  },
  {
    text: 'Fig.5: Digital Electrical Conductivity meter 5.',
  },
  {
    text: 'Data Analysis: The collected data of pH and EC were compared for different types of soil by using tables to evaluate the difference in quality of soils.',
  },
  {
    text: 'This study was based on difference in pH and presence of soluble salts in the samples.',
  },
  {
    text: 'Result and Discussion: • Different soil sample pH result: o Agriculture Soil: 7.23 o Garden Soil: 7.86 o Construction Soil: 5.65 o Pond Soil: 8.10 • Different soil sample EC result: o Agriculture Soil: 0.310 dS/m o Garden Soil: 0.486 dS/m o Construction Soil: 0.345 dS/m o Pond Soil: 0.345 dS/m From the above result it has',
  },
];

const PAGE_4_LINES: SampleAiLine[] = [
  {
    text: 'been observed that different soils have different pH and EC.',
  },
  {
    text: 'If the soil has pH more the 7 that means it has alkality.',
  },
  {
    text: '• Discussion: Agriculture Soil: From the result it has been observed that it has 7.38 pH that is almost neutral and EC is 0.310 dS/m means there is less amount of salt is present.',
  },
  {
    text: 'Garden Soil: From the result it has been observed that it has 7.86 pH that is near to alkaline and EC is 0.486 dS/m means it has less amount of salt is present.',
  },
  {
    text: 'Construction Soil: From the result it has observed that it has 8.65 pH that is highly alkaline and EC is 0.345 dS/m means it has less amount of salt is present.',
  },
  {
    text: 'Pond Soil: From the result it has been observed that it has 8.10 pH that is less than construction soil and EC is 1.256 dS/m meant it has very high amount of salt is present that other soil.',
  },
  {
    text: 'Conclusion: This study exhibits the correlation between the different types of land uses and chemical properties of soil and soil quality.',
    ai: true,
  },
  {
    text: 'Also it displays the electrical conductivity (EC) and pH is an indication of the fertility and salinity of the soil.',
    ai: true,
  },
  {
    text: 'The EC is also variable in each soil and pond soil has high EC value, which indicates that the number of soluble salts present in the soil is high.',
    ai: true,
  },
  {
    text: 'Construction soil has low amounts of soluble salts.',
    ai: true,
  },
  {
    text: 'The electrical conductivity (EC) of the agriculture soils is normal.',
    ai: true,
  },
  {
    text: 'Clearly there is a difference in pH and EC level of the soil samples from different land uses which shows the soil quantity and quality.',
    ai: true,
  },
  {
    text: 'Ranging from 7.32 to 8.10 sample are alkaline soils.',
    ai: true,
  },
  {
    text: 'When the construction soil is found to have high pH level, it is found to have high alkalinity.',
    ai: true,
  },
  {
    text: "The agriculture soil has low pH, which makes the soil's alkalinity low, suitable for the growth of the plants.",
    ai: true,
  },
  {
    text: 'The results of this study would give information that the soil needs to be monitored continually to have appropriate land management, good agricultural output and be environment protection.',
    ai: true,
  },
  {
    text: "The data obtained here can be utilized for future studies to see other physico-chemical parameters and nutrients which this study didn't.",
    ai: true,
  },
  {
    text: 'Soils from the different land uses will be further investigated to gain an understanding of their behaviour.',
    ai: true,
  },
  {
    text: 'Reference: Abebe, T., & Bekele, G.',
  },
  {
    text: '(2021). Soil quality indicators under varying land-use systems.',
    gapBefore: true,
  },
  {
    text: 'Soil Systems, 5(4), 72.',
  },
  {
    text: 'https://doi.org/10.3390/soilsystems5040072 Ahmed, F., Khan, M., & Ali, S.',
  },
  {
    text: '(2022). Comparative study of soil fertility indicators under different management systems.',
  },
  {
    text: 'Sustainability, 14(5), 2784.',
  },
  {
    text: 'https://doi.org/10.3390/su14052784 Ali, N., Hussain, S., & Khan, I.',
  },
  {
    text: '(2021). Soil chemical variations in relation to land-use changes.',
  },
  {
    text: 'Journal of Soils and Sediments, 21(8), 3121–3134.',
  },
  {
    text: 'https://doi.org/10.1007/s11368-021-02972-4 Bhatt, A., Sharma, R., Singh, P., Patel, M., & Verma, K.',
  },
  {
    text: '(2024). Comparative analysis of soil physico-chemical properties across different land-use systems.',
  },
  {
    text: 'International Journal of Plant & Soil Science, 36(9), 2840–2851.',
  },
  {
    text: 'https://doi.org/10.9734/ijpss/2024/v36i93066 Chen, J., Huang, B., & Li, Y.',
  },
  {
    text: '(2022). Soil chemical indicators as tools for assessing soil quality.',
  },
  {
    text: 'Ecological Indicators, 138, 108820.',
  },
  {
    text: 'https://doi.org/10.1016/j.ecolind.2022.108820 Choudhary, R., Singh, A., & Mehta, V.',
  },
  {
    text: '(2022). Assessment of soil quality based on pH and salinity indicators.',
  },
  {
    text: 'Environmental Research, 214, 113912.',
  },
  {
    text: 'https://doi.org/10.1016/j.envres.2022.113912 Das, P., Roy, S., & Dutta, A.',
  },
  {
    text: '(2023). Evaluation of soil salinity and pH under diverse ecosystems.',
  },
  {
    text: 'Environmental Challenges, 11, 100712.',
  },
  {
    text: 'https://doi.org/10.1016/j.envc.2023.100712 Dinka, T., & Lemma, B.',
  },
  {
    text: '(2024). Land-use effects on selected soil chemical properties in tropical ecosystems.',
  },
  {
    text: 'Scientific Reports, 14(1), 10542.',
  },
];

export function createInitialAiReportState(): AiReportState {
  return {
    metadata: {
      authorName: 'Muskan Shrestha',
      title:
        'Comparative Study Of Soil Quality Based On Ph And Electrical Conductivity In Different Land-Use Areas',
      submissionId: '5628042',
      submittedBy: 'rupesh.thakur@kalingauniversity.ac.in',
      submissionDate: '2026-05-11 13:23:28',
      totalPages: 15,
      totalSentences: 425,
      totalWords: 3546,
      documentType: 'Research Paper',
      language: 'English',
      fileName: 'Soil_Quality_Comparative_Study.docx',
    },
    aiPercent: 18,
    docPages: [
      { id: 'ai-page-2', html: buildAiPageHtml(PAGE_2_LINES) },
      { id: 'ai-page-3', html: buildAiPageHtml(PAGE_3_LINES) },
      { id: 'ai-page-4', html: buildAiPageHtml(PAGE_4_LINES) },
    ],
  };
}
