/** Advice for turning printed music into a file the app can read. */

export interface ScanTip {
  title: string;
  detail: string;
}

/** How to get a good scan, in the order a learner does it. */
export const SCANNING_TIPS: readonly ScanTip[] = [
  { title: 'Good light, no shadows', detail: 'Daylight or a bright lamp from the side. Keep your phone’s shadow off the page.' },
  { title: 'Flat and straight', detail: 'Press the book flat, and hold the phone straight above the page so the staves are level.' },
  { title: 'One page at a time, filling the photo', detail: 'Get the whole page in, edges included, as large as it will go.' },
  { title: 'Check the start of the piece', detail: 'Before practising, compare the clefs, key signature and time signature with the printed music.' },
  { title: 'Listen all the way through', detail: 'Play it back once at a slow speed while following the printed music. Mark any bar that sounds wrong.' },
];

export interface ScanTool {
  name: string;
  url: string;
  /** What it is and what it costs, in a few words. */
  about: string;
}

/**
 * Apps that read printed music (optical music recognition) and save MusicXML. They are separate
 * programs: the app links to them and never bundles them, so their licences don't apply to it.
 */
export const SCAN_TOOLS: readonly ScanTool[] = [
  { name: 'PlayScore 2', url: 'https://www.playscore.co/', about: 'Phone app that scans with the camera. Paid, with a free trial.' },
  { name: 'MuseScore Studio', url: 'https://musescore.org/', about: 'Free score editor. Imports PDFs through its online converter, and fixes any wrong notes.' },
  { name: 'Audiveris', url: 'https://audiveris.github.io/audiveris/', about: 'Free and open source, for a computer. Best with clean scans.' },
  { name: 'Soundslice', url: 'https://www.soundslice.com/', about: 'Website that scans PDFs and photos. Paid plans.' },
];
