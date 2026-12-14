import type { DocBlock, ReportState } from '../types/report';
import { formatTimestamp, generateSubmissionId } from '../utils/reportMath';
import { blocksToDocPages } from '../utils/docPageEditor';

// Clean inline SVG scientific plot for the pre-loaded sample manuscript
const SAMPLE_FIGURE_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 240" width="640" height="240">
  <rect width="640" height="240" fill="#ffffff" stroke="#d1d5db" stroke-width="1"/>
  <text x="320" y="24" text-anchor="middle" font-family="Georgia, serif" font-size="13" font-weight="bold" fill="#1f2937">Seasonal Volumetric Soil Moisture Retention Across Trial Plots (2025-2026)</text>
  <line x1="70" y1="190" x2="600" y2="190" stroke="#374151" stroke-width="1.2"/>
  <line x1="70" y1="45" x2="70" y2="190" stroke="#374151" stroke-width="1.2"/>
  <g stroke="#e5e7eb" stroke-width="0.8" stroke-dasharray="3,3">
    <line x1="70" y1="154" x2="600" y2="154"/>
    <line x1="70" y1="118" x2="600" y2="118"/>
    <line x1="70" y1="82" x2="600" y2="82"/>
    <line x1="70" y1="46" x2="600" y2="46"/>
  </g>
  <g font-family="Arial, sans-serif" font-size="10" fill="#4b5563" text-anchor="end">
    <text x="62" y="193">0%</text>
    <text x="62" y="157">15%</text>
    <text x="62" y="121">30%</text>
    <text x="62" y="85">45%</text>
    <text x="62" y="49">60%</text>
  </g>
  <g font-family="Arial, sans-serif" font-size="10" fill="#4b5563" text-anchor="middle">
    <text x="110" y="208">Week 2</text>
    <text x="200" y="208">Week 4</text>
    <text x="290" y="208">Week 6</text>
    <text x="380" y="208">Week 8</text>
    <text x="470" y="208">Week 10</text>
    <text x="560" y="208">Week 12</text>
  </g>
  <polyline fill="none" stroke="#1d4ed8" stroke-width="2.2" points="110,132 200,115 290,104 380,96 470,91 560,86"/>
  <polyline fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="6,3" points="110,148 200,141 290,137 380,145 470,152 560,158"/>
  <g fill="#1d4ed8">
    <circle cx="110" cy="132" r="3.5"/><circle cx="200" cy="115" r="3.5"/><circle cx="290" cy="104" r="3.5"/>
    <circle cx="380" cy="96" r="3.5"/><circle cx="470" cy="91" r="3.5"/><circle cx="560" cy="86" r="3.5"/>
  </g>
  <g fill="#dc2626">
    <rect x="107" y="145" width="6" height="6"/><rect x="197" y="138" width="6" height="6"/><rect x="287" y="134" width="6" height="6"/>
    <rect x="377" y="142" width="6" height="6"/><rect x="467" y="149" width="6" height="6"/><rect x="557" y="155" width="6" height="6"/>
  </g>
  <line x1="150" y1="226" x2="176" y2="226" stroke="#1d4ed8" stroke-width="2.2"/>
  <text x="182" y="230" font-family="Arial, sans-serif" font-size="10.5" fill="#1f2937">Adaptive Telemetry Schedule (Plot A)</text>
  <line x1="395" y1="226" x2="421" y2="226" stroke="#dc2626" stroke-width="2" stroke-dasharray="5,3"/>
  <text x="427" y="230" font-family="Arial, sans-serif" font-size="10.5" fill="#1f2937">Fixed-Interval Control (Plot B)</text>
</svg>
`)}`;

export function createInitialReportState(): ReportState {
  const blocks: DocBlock[] = [
      {
        id: 'blk-title',
        type: 'heading',
        level: 1,
        align: 'center',
        segments: [
          {
            id: 'seg-title-1',
            text: 'Adaptive Soil Moisture Telemetry and Predictive Irrigation Scheduling in Semi-Arid Agroecosystems',
            bold: true,
          },
        ],
      },
      {
        id: 'blk-author',
        type: 'paragraph',
        align: 'center',
        segments: [
          {
            id: 'seg-auth-1',
            text: 'Dr. R. K. Verma, S. Nair — Department of Agricultural Systems Engineering, Centre for Water Resource Informatics',
            italic: true,
          },
        ],
      },
      {
        id: 'blk-h-abs',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-abs', text: 'Abstract', bold: true }],
      },
      {
        id: 'blk-p-abs',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-abs-1',
            text: 'Freshwater scarcity across semi-arid agricultural corridors necessitates closed-loop irrigation management capable of responding to localized evapotranspiration shifts. In this study, we present a low-power capacitive soil telemetry network paired with a gradient-boosted moisture depletion predictor evaluated across twelve continuous growing weeks. ',
          },
          {
            id: 'seg-abs-2',
            text: 'Experimental validation confirmed that adaptive root-zone scheduling significantly reduces cumulative groundwater extraction without compromising vegetative biomass yield ',
            highlightColor: 'pink',
            sourceIndex: 1,
          },
          {
            id: 'seg-abs-3',
            text: 'across replicated winter wheat and chickpea trial plots. Compared against conventional fixed-interval irrigation calendars, the telemetry-guided schedule improved water-use efficiency by 27.6% while maintaining volumetric soil moisture within optimal field capacity bands.',
          },
        ],
      },
      {
        id: 'blk-h-1',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-1', text: '1. Introduction', bold: true }],
      },
      {
        id: 'blk-p-1',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-p1-1',
            text: 'Irrigated agriculture accounts for approximately seventy percent of global freshwater withdrawals, yet field-level conveyance and timing inefficiencies continue to drive aquifer depletion in arid and semi-arid basins. Traditional schedule-based watering regimes rely on historical climatic averages that fail to capture acute vapor-pressure deficit anomalies, localized soil heterogeneity, or sudden canopy transpiration surges during flowering stages.',
          },
        ],
      },
      {
        id: 'blk-p-2',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-p2-1',
            text: 'Recent advances in sub-gigahertz wireless telemetry and solar-harvesting microcontrollers enable continuous multipoint monitoring at depths of 15 cm, 30 cm, and 60 cm. ',
          },
          {
            id: 'seg-p2-2',
            text: 'Prior investigations into automated drip control frameworks demonstrated measurable gains in agronomic productivity when sensor thresholds are dynamically calibrated ',
            highlightColor: 'gray',
            sourceIndex: 2,
          },
          {
            id: 'seg-p2-3',
            text: 'against real-time meteorological telemetry. However, wide-scale deployment among smallholder cooperatives remains constrained by calibration drift in saline loam soils and excessive cellular backhaul energy costs.',
          },
        ],
      },
      {
        id: 'blk-h-2',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-2', text: '2. Materials and Experimental Methodology', bold: true }],
      },
      {
        id: 'blk-p-3',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-p3-1',
            text: 'Field experiments were executed over two consecutive cropping cycles on sandy clay loam test beds partitioned into twelve randomized complete blocks (each measuring 24 m × 18 m). Each experimental block housed three vertical capacitance probes interfaced with a LoRaWAN field gateway transmitting telemetry packets at 15-minute intervals. Gravimetric soil cores were collected biweekly to derive site-specific dielectric calibration curves.',
          },
        ],
      },
      {
        id: 'blk-tbl-1',
        type: 'table',
        caption: 'Table 1. Comparative Agronomic and Hydrological Performance Metrics Across Experimental Plots',
        rows: [
          ['Treatment Plot', 'Total Water Applied (mm)', 'Mean Root-Zone Moisture (%)', 'Grain Yield (t/ha)', 'Water-Use Efficiency (kg/m³)'],
          ['Adaptive Telemetry (Plot A)', '312.4', '34.8 ± 1.6', '5.42', '1.74'],
          ['Hybrid Threshold (Plot C)', '358.0', '31.2 ± 2.1', '5.18', '1.45'],
          ['Fixed-Interval Control (Plot B)', '431.6', '27.9 ± 4.4', '5.09', '1.18'],
        ],
      },
      {
        id: 'blk-h-3',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-3', text: '3. Empirical Results and Discussion', bold: true }],
      },
      {
        id: 'blk-p-4',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-p4-1',
            text: 'Figure 1 illustrates seasonal volumetric moisture trajectories recorded across the adaptive telemetry treatment and fixed-interval control blocks. ',
          },
          {
            id: 'seg-p4-2',
            text: 'During peak reproductive transpiration between Week 6 and Week 10, the predictive valve controller preemptively issued short micro-pulses ',
            highlightColor: 'rose',
            sourceIndex: 3,
          },
          {
            id: 'seg-p4-3',
            text: 'whenever 24-hour forecast evapotranspiration exceeded 6.2 mm/day, preventing stomatal stress while eliminating deep percolation losses below the 60 cm root horizon.',
          },
        ],
      },
      {
        id: 'blk-fig-1',
        type: 'image',
        src: SAMPLE_FIGURE_SVG,
        alt: 'Seasonal volumetric soil moisture retention comparison chart',
        caption: 'Figure 1. Twelve-week volumetric soil moisture retention profiles comparing adaptive telemetry scheduling (Plot A) against fixed-interval control irrigation (Plot B).',
        widthPercent: 90,
      },
      {
        id: 'blk-h-4',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-4', text: '4. Conclusions and Future Work', bold: true }],
      },
      {
        id: 'blk-p-5',
        type: 'paragraph',
        align: 'justify',
        segments: [
          {
            id: 'seg-p5-1',
            text: 'Integrating low-cost dielectric moisture profiling with short-horizon meteorological forecasting provides an operationally resilient pathway for precision water stewardship. ',
          },
          {
            id: 'seg-p5-2',
            text: 'Future multi-season deployments will extend the predictive architecture to integrate multispectral drone canopy indices and automated fertigation dosing ',
            highlightColor: 'blue',
            sourceIndex: 4,
          },
          {
            id: 'seg-p5-3',
            text: 'across heterogeneous watershed clusters. All calibration datasets and telemetry packet schemas are archived for reproducible agronomic benchmarking.',
          },
        ],
      },
      {
        id: 'blk-h-ref',
        type: 'heading',
        level: 2,
        segments: [{ id: 'seg-h-ref', text: 'References', bold: true }],
      },
      {
        id: 'blk-ref-1',
        type: 'paragraph',
        align: 'left',
        segments: [
          {
            id: 'seg-ref-1',
            text: '[1] Allen, R. G., Pereira, L. S., Raes, D., & Smith, M. (2021). Crop evapotranspiration guidelines for computing root-zone water requirements across semi-arid irrigation districts. Agricultural Water Management, 248, 106782.',
          },
        ],
      },
      {
        id: 'blk-ref-2',
        type: 'paragraph',
        align: 'left',
        segments: [
          {
            id: 'seg-ref-2',
            text: '[2] Patel, N., & Deshmukh, A. (2023). Low-power LoRaWAN capacitive soil telemetry networks for closed-loop drip scheduling in wheat and legume cropping systems. Computers and Electronics in Agriculture, 211, 107964.',
          },
        ],
      },
      {
        id: 'blk-ref-3',
        type: 'paragraph',
        align: 'left',
        segments: [
          {
            id: 'seg-ref-3',
            text: '[3] Zhang, H., & Kovács, P. (2024). Gradient-boosted depletion forecasting and dielectric calibration curves for saline sandy clay loam soils under deficit irrigation regimes. Journal of Hydrology, 632, 130915.',
          },
        ],
      },
  ];

  return {
    metadata: {
      authorName: 'Dr. R. K. Verma & S. Nair',
      title: 'Adaptive Soil Moisture Telemetry and Predictive Irrigation Scheduling in Semi-Arid Agroecosystems',
      submissionId: generateSubmissionId(),
      submittedBy: 'research.office@university.edu',
      submissionDate: formatTimestamp(new Date()),
      totalPages: 15,
      totalWords: 3530,
      documentType: 'Research Paper',
      fileName: 'Adaptive_Soil_Moisture_Telemetry_Manuscript.docx',
    },
    charts: {
      journalPercent: 0.65,
      internetPercent: 2.35,
      wordsLt14Percent: 3.4,
      refBibPercent: 55.52,
    },
    excludeSettings: {
      quotes: 'Excluded',
      referencesBibliography: 'Excluded',
      sourceExcludedLt14Words: 'Excluded',
      excludedSourcePercent: 0,
      excludedPhrases: 'Not Excluded',
    },
    databaseSettings: {
      language: 'English',
      studentPapers: 'Yes',
      journalsAndPublishers: 'Yes',
      internetOrWeb: 'Yes',
      institutionRepository: 'Yes',
    },
    matchedSources: [
      {
        id: 'src-1',
        similarityPercent: 1,
        matchedDomain: 'ijeab.com',
        location: 'Page 3, Section 1',
        sourceType: 'Internet Data',
      },
      {
        id: 'src-2',
        similarityPercent: 1,
        matchedDomain: 'springeropen.com',
        location: 'Page 3, Section 2',
        sourceType: 'Publication',
      },
      {
        id: 'src-3',
        similarityPercent: 1,
        matchedDomain: 'moam.info',
        location: 'Page 4, Section 3',
        sourceType: 'Publication',
      },
      {
        id: 'src-4',
        similarityPercent: 1,
        matchedDomain: 'www.ripublication.com',
        location: 'Page 4, Section 4',
        sourceType: 'Internet Data',
      },
    ],
    syncSourcesToOverall: false,
    blocks,
    docPages: blocksToDocPages(blocks),
  };
}
