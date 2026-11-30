import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export {
  relievingLetterHtml,
  salarySlipHtml,
  type RelievingLetterData,
  type SlipSettings,
} from './document-html';

export async function sharePdf(html: string) {
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  }
  return uri;
}
