import type { DocBlock } from '../types/report';
import type { TurnitinAiReportState } from '../types/turnitinAi';
import {
  blocksToTurnitinAiPages,
  scaleTurnitinAiHighlightsToPercent,
} from '../utils/turnitinAiEngine';

export const TURNITIN_AI_DISCLAIMER_TEXT =
  "Our AI writing assessment is designed to help educators identify text that might be prepared by a generative AI tool. Our AI writing assessment may not always be accurate (i.e., our AI models may produce either false positive results or false negative results), so it should not be used as the sole basis for adverse actions against a student. It takes further scrutiny and human judgment in conjunction with an organization's application of its specific academic policies to determine whether any academic misconduct has occurred.";

const SAMPLE_TURNITIN_AI_BLOCKS: DocBlock[] = [
  {
    id: 'trn-ai-h1',
    type: 'heading',
    level: 1,
    align: 'center',
    segments: [{ id: 's-h1', text: 'CHAPTER 1: INTRODUCTION', bold: true }],
  },
  {
    id: 'trn-ai-h2',
    type: 'heading',
    level: 2,
    segments: [{ id: 's-h2', text: '1.1 Background of the Study', bold: true }],
  },
  {
    id: 'trn-ai-p1',
    type: 'paragraph',
    align: 'justify',
    segments: [
      {
        id: 's-p1',
        text: 'Deoxyribonucleic acid (DNA) profiling has fundamentally transformed the landscape of modern forensic science. Since its introduction by Sir Alec Jeffreys in 1984, forensic DNA analysis has evolved from restriction fragment length polymorphism (RFLP) methods to the highly sensitive and standardized Short Tandem Repeat (STR) typing techniques currently employed in crime laboratories worldwide [1]. STR profiling exploits naturally occurring tandem repeat sequences distributed throughout the human genome, where the number of repeat units varies between individuals, generating a uniquely identifying genetic fingerprint.',
      },
    ],
  },
  {
    id: 'trn-ai-p2',
    type: 'paragraph',
    align: 'justify',
    segments: [
      {
        id: 's-p2',
        text: 'In contemporary forensic practice, STR analysis is routinely applied in criminal investigations, missing persons identification, parentage disputes, mass disaster victim identification, and the development of forensic DNA databases. National systems such as the Combined DNA Index System (CODIS) in the United States and the National DNA Database (NDNAD) in the United Kingdom rely on standardized STR loci, enabling systematic comparison of forensic profiles against millions of reference entries [2]. The discriminatory power of STR profiling is extraordinary, with random match probabilities frequently on the order of one in several quadrillion for unrelated individuals.',
      },
    ],
  },
  {
    id: 'trn-ai-p3',
    type: 'paragraph',
    align: 'justify',
    segments: [
      {
        id: 's-p3',
        text: 'Despite its strengths, forensic DNA profiling encounters significant analytical limitations when samples are severely degraded, contaminated, or contain minimal template quantities from trace biological evidence. Environmental exposure to ultraviolet radiation, microbial enzymatic activity, elevated humidity, and soil humic compounds accelerates phosphodiester backbone fragmentation across crime-scene substrates. When DNA fragments fall below standard amplicon length thresholds, capillary electrophoresis electropherograms frequently exhibit allelic dropout, heterozygous peak imbalance, and stochastic amplification artifacts that complicate statistical likelihood interpretation.',
      },
    ],
  },
  {
    id: 'trn-ai-h3',
    type: 'heading',
    level: 2,
    segments: [{ id: 's-h3', text: '1.2 Advances in Massively Parallel Sequencing', bold: true }],
  },
  {
    id: 'trn-ai-p4',
    type: 'paragraph',
    align: 'justify',
    segments: [
      {
        id: 's-p4',
        text: 'To address these challenges, forensic genetics laboratories have increasingly adopted Massively Parallel Sequencing (MPS) platforms capable of interrogating both length-based polymorphisms and internal nucleotide sequence variants within a single multiplexed assay. Unlike conventional capillary electrophoresis, MPS enables simultaneous analysis of autosomal STRs, Y-chromosomal markers, X-chromosomal loci, and ancestry-informative single nucleotide polymorphisms (SNPs) across compromised specimens. By shortening target amplicon sizes and resolving isoallelic sequence variation, next-generation workflows substantially improve mixture deconvolution and kinship resolution in complex forensic casework [3].',
      },
    ],
  },
  {
    id: 'trn-ai-p5',
    type: 'paragraph',
    align: 'justify',
    segments: [
      {
        id: 's-p5',
        text: 'Laboratory validation protocols established by international forensic consortia emphasize strict quality assurance benchmarks, reproducibility testing, and standardized bioinformatics pipelines prior to courtroom admissibility. Quantitative validation across serial template dilutions confirms consistent heterozygous balance, low stutter ratios, and minimal inter-locus cross-reactivity across accredited testing facilities. Integrating probabilistic genotyping software with curated allele frequency databases further strengthens objective evidentiary weight calculations across diverse human populations.',
      },
    ],
  },
  {
    id: 'trn-ai-ref-h',
    type: 'heading',
    level: 2,
    segments: [{ id: 's-ref-h', text: 'References', bold: true }],
  },
  {
    id: 'trn-ai-ref1',
    type: 'paragraph',
    segments: [
      {
        id: 's-r1',
        text: '[1] Butler, J. M. (2015). Advanced topics in forensic DNA typing: Interpretation. Academic Press.',
      },
    ],
  },
  {
    id: 'trn-ai-ref2',
    type: 'paragraph',
    segments: [
      {
        id: 's-r2',
        text: '[2] Alonso, A., et al. (2018). Current state-of-art of STR sequencing in forensic genetics. Electrophoresis, 39(21), 2655-2668.',
      },
    ],
  },
  {
    id: 'trn-ai-ref3',
    type: 'paragraph',
    segments: [
      {
        id: 's-r3',
        text: '[3] Børsting, C., & Morling, N. (2015). Next generation sequencing and its applications in forensic genetics. Forensic Science International: Genetics, 18, 78-89.',
      },
    ],
  },
];

export function createInitialTurnitinAiState(): TurnitinAiReportState {
  const basePages = blocksToTurnitinAiPages(SAMPLE_TURNITIN_AI_BLOCKS, 34);
  const aiOnlyPercent = 89;
  const aiParaphrasedPercent = 0;

  const scaled = scaleTurnitinAiHighlightsToPercent(
    basePages,
    aiOnlyPercent,
    aiParaphrasedPercent,
    true
  );

  return {
    metadata: {
      coverKicker: 'Turnitin Report',
      documentTitle: 'Thesis DNA.pdf',
      folderName: 'Turnitin',
      assignmentName: 'Mehak',
      institutionName: 'Symbiosis International University',
      submissionId: 'trn:oid:::30110:134859187',
      submissionDate: 'Apr 14, 2026, 10:28 AM GMT+5:30',
      downloadDate: 'Apr 14, 2026, 10:35 AM GMT+5:30',
      fileName: 'Thesis_DNA.pdf',
      fileSize: '380.7 KB',
      totalPages: 25,
      totalWords: 7517,
      totalCharacters: 42772,
    },
    detection: {
      aiOnlyPercent,
      aiOnlyGroupCount: 39,
      aiParaphrasedPercent,
      aiParaphrasedGroupCount: 0,
      maskBelowTwenty: true,
    },
    disclaimerText: TURNITIN_AI_DISCLAIMER_TEXT,
    blocks: SAMPLE_TURNITIN_AI_BLOCKS,
    docPages: scaled.pages,
  };
}
