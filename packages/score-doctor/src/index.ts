/**
 * @pianomg/score-doctor: checks an imported score before practice. Finds bars a scan probably got
 * wrong, explains each in plain words with how to fix it, and guides learners to a good scan.
 */
export { diagnose, type Diagnosis, type DiagnoseOptions, type Finding, type FindingCode, type BarFindings, type Severity } from './diagnose.js';
export { SCANNING_TIPS, SCAN_TOOLS, type ScanTip, type ScanTool } from './guide.js';
export { ScoreDoctorElement, defineScoreDoctor, type BarRequest } from './element.js';
