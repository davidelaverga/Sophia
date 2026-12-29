// What is said aloud in the simulated evening (self-story.ts), each line with when each of its words comes (seconds), and how loud it is
// thirty times a second, A to Z. Read by Kokoro's voices, on this computer (fixtures/voices/); made with the prototype's own maker.
import { TABLE } from './table-lines.ts'

export interface Line {
  text: string
  /** How long it takes, in seconds. */
  dur: number
  at: readonly number[]
  loud: string
}
export const LINES = {
  ...TABLE,
  m1: {
    text: 'I want to write to my sister. We haven’t really talked since August.',
    dur: 3.52,
    at: [0.0, 0.12, 0.26, 0.36, 0.58, 0.72, 0.84, 1.5, 1.78, 2.06, 2.2, 2.6, 2.8],
    loud: 'AGUXZQUYNHPMLLYXXTOGAKIOPRPNHLNLTKIJLBKQRNIEBAAAAAAAAJSSSYPOTLHLTXXTPRMBNHMSSSKBDFKJMNILJNPQPFHQKFFHJBHFAA',
  },
  s1: {
    text: 'Since August. What happened, if you want to tell me?',
    dur: 2.86,
    at: [0.0, 0.24, 0.88, 1.28, 1.68, 1.92, 2.0, 2.18, 2.28, 2.44],
    loud: 'AFKJWXZMPJBCTQSWQHNNJIGIJKDGCAAAAAAAAFRWIJKRVTLAJRPOOOKHGMEELSOOQQNMNHBLFLNNMKIHEFDAAA',
  },
  m2: {
    text: 'Nothing big. I cancelled on her twice, and then it felt too late to call.',
    dur: 3.86,
    at: [0.0, 0.26, 0.7, 0.9, 1.22, 1.46, 1.56, 1.9, 2.38, 2.52, 2.6, 2.78, 2.98, 3.18, 3.38],
    loud: 'AJSZTIDDRRUUODWVTTQICEDCBBCPQHGHOXTLGOMMPLJTPNMNKBMENUTTPLJEHLMJDAAAAABNSWVXTTMEFFVWUKBBPIPPOOTUSLFAIKGAHFOQQOMKIDAA',
  },
  s2: {
    text: 'It doesn’t sound too late to me. What do you miss about her?',
    dur: 3.03,
    at: [0.0, 0.14, 0.44, 0.64, 0.86, 1.12, 1.26, 1.6, 1.96, 2.06, 2.16, 2.34, 2.54],
    loud: 'AABXNBQZXLLSNJNMJWRQSRRMJMGQROKQRRMHALKIKIIHHKFAAAAAAAAAABLVTLOOQUVUVUPMLSJNSPMKHEHJIGFCAAA',
  },
  m3: {
    text: 'The way she laughs at her own jokes before she finishes them.',
    dur: 2.9,
    at: [0.0, 0.1, 0.18, 0.38, 0.64, 0.84, 0.94, 1.12, 1.48, 1.86, 2.04, 2.34],
    loud: 'AOTMYZVWPPQJQNSUUVTLGDJKMLHKQUNQSSQQRQFILQVTROMFAEGIBBMHEHOJMKLFCLQPNIOLKNIMLAJOLJJHEAAA',
  },
  s3: {
    text: 'That belongs in the letter. Shall I write it, with your words?',
    dur: 3.14,
    at: [0.0, 0.14, 0.44, 0.78, 0.86, 1.32, 1.68, 1.84, 2.12, 2.32, 2.4, 2.52],
    loud: 'AASVRLBATXQSWUVWWWYZPPORTQPNLONMHJHFGHCAAAAAAAAAAJOPYSWWXWLIVTUTRKSQMCBHOEFMPNINQOLIIHFDNQOIBAA',
  },
  s4: {
    text: 'Here it is. What’s in your own words is marked. And I made one thing up: the weekend by the sea. Keep it, or take it out?',
    dur: 7.1,
    at: [
      0.0, 0.16, 0.28, 0.6, 0.98, 1.04, 1.14, 1.3, 1.58, 1.74, 2.36, 2.74, 2.82, 3.04, 3.22, 3.44, 3.82, 4.14, 4.4,
      4.76, 4.86, 5.52, 5.9, 6.14, 6.28, 6.48, 6.66,
    ],
    loud: 'ADFLXYXYSRXWWTQMJOOLHBAGMOXVGKPPTUUVXYXXVUSPRQQQIMLNNNNTQPONKGEAFDILCAAAAAAAAAAAAQXUYXXYZVWXROMOWXUXRCGTSTSRRPNGADCBAAAAAAAHXVMMXWSGGHQSQPQOKBSUQMFNLPPPMONKIIJIBAAAAAAAAAAAAGIQWVEAORONJDBEPRODKMGQPGELOKOMLMICEFBAAA',
  },
  s5k: {
    text: 'Then let’s see if it can be done. Shall I plan the weekend?',
    dur: 3.03,
    at: [0.0, 0.16, 0.48, 0.6, 0.74, 0.82, 0.92, 1.06, 1.52, 1.8, 1.94, 2.16, 2.32],
    loud: 'AHJYZXWVUTVUIBRSQMPOUSLDLKBFHQNLNHIPOKIHGIIBAAAAAAAAAHNRVYXTEEEMUTTTUTOLRQNDEFLLIHGGGFICAAA',
  },
  s5t: {
    text: 'It’s out. Now it only says what you told me. We can still plan a weekend, if you’d like to ask her later.',
    dur: 5.95,
    at: [
      0.0, 0.12, 0.38, 0.74, 1.08, 1.3, 1.58, 1.78, 1.92, 2.16, 2.56, 2.96, 3.1, 3.36, 3.64, 3.8, 4.34, 4.68, 4.82,
      4.96, 5.08, 5.3, 5.42,
    ],
    loud: 'EXMGRSVTSUSMFAGHCAACRTVTRTUWWVPKQPKIRVUVVUTLONMSSOMJGPOFFKOJFJDKPMNGBHIGDFCAAAAAAAAAAAAAAQTGGVZXSQMDQVSRGAECTRRRRRQLJSSOEAGKMKJJJKMKHBAAAAAJSEGRWIOXSKBIMPJROOKKLCDNNJLLKJHHFGEDAAA',
  },
  s6f: {
    text: 'The weekend is there, but I couldn’t check the train. The timetable didn’t answer, twice.',
    dur: 5.08,
    at: [0.0, 0.1, 0.32, 0.64, 0.98, 1.18, 1.26, 1.58, 1.74, 1.92, 2.5, 2.94, 3.5, 3.88, 4.3],
    loud: 'AKZUNVXUGAGRVUTVTMSPMPHEROMLLLLKFAESMUQKBGGTQTOHJNKORHADALLCJGMOLJIFGFHHBAAAAAAAAAAAAAAAMSFNLPYWUUVLKSVVJMTRNGHXVRXPGJPQPOKLMKLLJJIDAAAGDNXYRKGEDILNLGBAA',
  },
  s6o: {
    text: 'The train is checked. It leaves at ten thirty, not at ten, so I moved lunch.',
    dur: 4.57,
    at: [0.0, 0.12, 0.28, 0.46, 1.04, 1.48, 1.72, 1.9, 2.1, 2.52, 2.74, 2.9, 3.28, 3.54, 3.66, 3.9],
    loud: 'ACVNKLLZXUVVXXPPMCKJKXSKFCADAICAAAAAAAAAAAAAVUKNRWVUWNMRXPCIHITUWVKDRRPNIMJJJIEDLRUVWQSGBKFMRPNNKLMMFBAADJNSWYTTTUUUUSIEEIKNRRPJGEFKJJFBA',
  },
  s6u: {
    text: 'Alright. The train stays marked as not checked, so you don’t rely on it.',
    dur: 4.14,
    at: [0.0, 0.48, 0.86, 1.08, 1.32, 1.74, 1.94, 2.12, 2.64, 2.94, 3.06, 3.3, 3.42, 3.7],
    loud: 'AAVVVXSNWSRQOJCEFBAAAAAAABVNKMLZXXWXXTOIKVTTVPOLXUTSRLBAHNNKLQSROMECMMFRPKGFACAHEAAAAACHMTWRRWJXWTIIOQMNPPRSROJJKIJIGDAFCAAAA',
  },
  s7: {
    text: 'Do you want a picture to go with the letter?',
    dur: 1.98,
    at: [0.0, 0.14, 0.22, 0.4, 0.54, 0.84, 1.04, 1.18, 1.3, 1.38],
    loud: 'AAHMQWYYUOVYWZVVUGAGFQGEIOMMRPGMNFOTTPOPCDONMQTUOJIHHGDBAAAA',
  },
  s7b: {
    text: 'Do you want a picture of the place?',
    dur: 1.73,
    at: [0.0, 0.14, 0.22, 0.4, 0.52, 0.84, 1.04, 1.12],
    loud: 'AAGNSUWWTOVYVZUVTFBFGPHDHMKNQQTMGDQGDDKMIHGFILLIDAAA',
  },
  s8: {
    text: 'There. You can move the sun, if another hour suits you better.',
    dur: 3.48,
    at: [0.0, 0.32, 0.58, 0.76, 0.96, 1.14, 1.52, 1.84, 2.04, 2.4, 2.74, 2.98],
    loud: 'ACOYXWWTRNICBAAAALURCJUYWVVYZWOEEESMOMKROMLJJKKEAAAAAALREHWUSVXPQWVTHARRRTRQOMMOLOQSLDFOKPPDPMKHIHFEDBAAA',
  },
  s12: {
    text: 'Shall I put it on the letter, like a postcard?',
    dur: 2.35,
    at: [0.0, 0.12, 0.2, 0.38, 0.5, 0.62, 0.72, 1.08, 1.36, 1.48],
    loud: 'BJOQVYZWFEEWTPUYMQOTTSSPOPRSMMMKKLGBAAADPTMFSHBFFUURORLEDELLJHGFECAAAAA',
  },
  s13: {
    text: 'There. Now it’s a card, with two sides. You can turn it.',
    dur: 3.2,
    at: [0.0, 0.32, 0.52, 0.76, 0.86, 1.08, 1.28, 1.44, 2.06, 2.44, 2.56, 2.78],
    loud: 'AFIXYXXVSPMIDEMTSRRVWTJOOLCGGPRQOOOKHGOKDBJLOSPLMLRNJIGGHJGENKEAAAAAAAAANWNEPZVPLJFOUUOMJEBEFBAA',
  },
  s14: {
    text: 'The letter says you’ll book the train. Shall I say which one?',
    dur: 3.11,
    at: [0.0, 0.1, 0.3, 0.5, 0.72, 0.98, 1.06, 1.56, 1.98, 2.12, 2.34, 2.54],
    loud: 'AKXTTYZYPUTPNNLUVSLKNUROHCPULBFBJOCIHIQOLJIIIIKEAAAAAAAAAEJKYVXXWTMNMQSTVUMQUPBKJDILKJHGGFCAAA',
  },
  s15: {
    text: 'There. Now it says the ten thirty.',
    dur: 1.94,
    at: [0.0, 0.32, 0.54, 0.72, 0.88, 1.04, 1.2],
    loud: 'ABFXZXXUQLFBAAITVUUXYTJHSMTSNPDONLOIRPRQFBPSRPJJGGGEDBAAAAA',
  },
  s9: {
    text: 'One thing for next time. Shall I remember that you’re asking Inés to the sea in January?',
    dur: 5.16,
    at: [0.0, 0.18, 0.4, 0.62, 0.76, 1.44, 1.88, 2.02, 2.36, 2.7, 2.86, 3.24, 3.68, 3.84, 3.94, 4.18, 4.38],
    loud: 'AIMVWTTQGABQSRRQIEGPPOONJBGJJIGLJHFFEFGFAAAAAAAAAAAAAAEILXUUZXVQMVTVTUTTRTPPQNMICQLEHMNOGBTPPNKMLBJQRNEAKTUTSROLIKELJFHMKNMNKNNNMKIKNNJJJPMOPRPLIIGGGFDDBAA',
  },
  s10y: {
    text: 'I’ll remember it. You can make me forget it whenever you want.',
    dur: 3.33,
    at: [0.0, 0.2, 0.54, 0.92, 1.32, 1.44, 1.6, 1.72, 2.0, 2.22, 2.48, 2.74],
    loud: 'AAATSUUVMLXWYWWTTSTPPNKIHGBLMBAAAAAAAAALTJHSZXWTPBCPVQGHKQHEORSOMPMGBDFOPPQRTMEPRNMPOIKMMJJHDBKQHBAA',
  },
  s10n: {
    text: 'Alright, I won’t remember it.',
    dur: 1.77,
    at: [0.0, 0.49, 0.59, 0.85, 1.22],
    loud: 'AAEYWZUMYVVSNIBNKBAAPSVSKSYYPFEKRRSSTTVTJNIIHFBHQGBAAA',
  },
  m4: {
    text: 'Make this part warmer.',
    dur: 1.49,
    at: [0.0, 0.26, 0.44, 0.66],
    loud: 'AKTYZXYSGGFCTVMVGAFPUUTQGJEJPSTTPPPPMKIGECBAA',
  },
  s11: { text: 'Is this closer?', dur: 1.17, at: [0.0, 0.18, 0.3], loud: 'AQZYUOLDSXOLKBGDTTQNKJJMNLIIIDBAAAAA' },
  q0: {
    text: 'I can’t hear you yet. Is it the right microphone?',
    dur: 2.82,
    at: [0.0, 0.14, 0.46, 0.58, 0.78, 1.12, 1.5, 1.58, 1.66, 1.86],
    loud: 'AATVUEGIFNURPGEFFPTSSONPMJKNMKIEBMGBAAAAAAABZTXUIEWQKUTUURLCOSRQSSDEESJFEKNJHGGHGCAAA',
  },
  q1: {
    text: 'Give me a moment.',
    dur: 1.11,
    at: [0.0, 0.18, 0.32, 0.38],
    loud: 'AGFLZYKENQRTTTRSSSTOMKIJGDJNHDAAAA',
  },
  q2: {
    text: 'There you are. Go on, I have what you said so far.',
    dur: 3.01,
    at: [0.0, 0.14, 0.28, 0.64, 1.0, 1.42, 1.6, 1.76, 1.94, 2.02, 2.24, 2.38],
    loud: 'ABRXWWTPPUUSOOLLLIHIDAAAAAAAAGUYZXVSVTQQPPQOJBAAQQNJJOVKDNNEKOMPOMQQIDQQNPMFFEIPJHGFFECBAAA',
  },
  q3: {
    text: 'Did you say “write”, or “ride”?',
    dur: 1.71,
    at: [0.0, 0.14, 0.22, 0.42, 0.68, 1.02],
    loud: 'AAHWRJQZVPRNVUVVSJRSPPOMGCCAAFSRPKPUSOOLIFGGDEBAAAAA',
  },
  q4: {
    text: 'Did you say “cancelled”, or “counselled”?',
    dur: 2.15,
    at: [0.0, 0.12, 0.18, 0.36, 0.98, 1.26],
    loud: 'ADSUNUZSOLWXRIHFGVRRPILJOPMMNFDBAAAAAOVOBGLSVVVXWMMKROLIGIEECAAAA',
  },
  q5: {
    text: 'You’re back. I have everything you said.',
    dur: 2.03,
    at: [0.0, 0.12, 0.44, 0.72, 0.88, 1.2, 1.46],
    loud: 'AFMWZRDTUQONMICADBAAANQPLMSPFKBQVQGMSPDCQPPOOMMQOKJHFFFDCBAAA',
  },
  t1: {
    text: 'Same words, two looks. Which should I use for you from now on?',
    dur: 3.54,
    at: [0.0, 0.28, 0.66, 0.84, 1.46, 1.82, 1.96, 2.08, 2.3, 2.48, 2.62, 2.8, 2.96],
    loud: 'AEIKQWVUSVVUTSQPPPPJGJHACMGPSRNKOLHDAAHIIHCAAAAAAAAAARUDOOMXMXZWTPNRTSMMICFPNKNRPFEMMPONMNPNLOROLJHFGGEAAAA',
  },
  t2: {
    text: 'Good. I’ll make the next ones like this.',
    dur: 2.07,
    at: [0.0, 0.36, 0.7, 0.78, 0.9, 1.1, 1.28, 1.48],
    loud: 'AAHUYXZXWRJIEAAAAEVVXXXVOBCUSSSRKDLHFNQQPNIQPOHCAFMHGFGLKKHCAAA',
  },
  t3: {
    text: 'Just for this one, or for new things too?',
    dur: 2.33,
    at: [0.0, 0.24, 0.38, 0.52, 0.84, 1.16, 1.3, 1.46, 1.68],
    loud: 'ADKPZWLMHGCRULNTOLLEJMMLKLLFBAAAAHUYSFEITSTVUSJBNPONNJIGIKLPOJHEEEBAAA',
  },
  d1: {
    text: 'Sophia, what’s my schedule today?',
    dur: 2.18,
    at: [0.0, 0.56, 0.96, 1.08, 1.42],
    loud: 'ADJNSYZPGFDLVWVSURPMJGKSVJBKLERRSRPLLRRLURGILNNIBIKLGSTROMKJIFBAAA',
  },
  d2: {
    text: 'Two meetings. The weekly sync is next, and then the rollout review. And three tasks are yours: five customers, the invoices, and writing to each.',
    dur: 9.15,
    at: [
      0.0, 0.22, 0.9, 1.12, 1.5, 1.77, 1.95, 2.42, 2.65, 2.92, 3.15, 3.57, 4.15, 4.37, 4.7, 5.02, 5.25, 5.62, 5.9, 6.62,
      6.85, 7.52, 7.75, 8.17, 8.35,
    ],
    loud: 'GMHVXVYXUSSMROJGFHJGFIHCAAAAAAAAAAAACTRNWUKBDMRRLKKLRQQJBILLIIPQQPLIGBAFGHEFDAHSTTTSTTUQKQTSSRQSTSPHEJNLFCIIIGFFHFAAAAAAAAAAAAAACTWTDDIIQPQNBJGJLRSSOJKJFEIJOONLIOQPNNJHFFFJJHBAAAAAAAABCXXTTVUNDBGGNRIKJCNOMMLKMONJIHEAADQKGPYZXSKTSNLIJHLMNLIIIFHPQOMMQQQRQJONNLIGLEIJGFDAFJJHCAA',
  },
  d3: {
    text: 'Read me my notes.',
    dur: 1.41,
    at: [0.0, 0.26, 0.4, 0.58],
    loud: 'AGKOZWUTNLGSQQQPSTRPPOPRTSQNMGADILLIFECBAAA',
  },
  d4: {
    text: 'There’s one. Moving to the new flat, in January.',
    dur: 2.94,
    at: [0.0, 0.3, 0.8, 1.14, 1.32, 1.4, 1.56, 2.0, 2.16],
    loud: 'AAMTSRQNSIFPROMKKKHBAAAAAAAABUYZVLHVTSLOIIJRQRRQOFGFFJQSQONNGABDOPMILNONQQQPJIJHHFGEDBAAA',
  },
  d5: {
    text: 'About the checklist: send it by itself.',
    dur: 2.28,
    at: [0.0, 0.22, 0.3, 0.88, 1.12, 1.26, 1.42],
    loud: 'AQQJZVTKENNEQJQRGBFJOPKFHHAHFBFKJTRSQNPDCHQPPOPRQIBIKINPPNMJEDDDDBAAA',
  },
  d6: {
    text: 'Everyone in the project will see it, and it can’t be changed after. Shall I send it?',
    dur: 4.86,
    at: [0.0, 0.32, 0.52, 0.58, 0.96, 1.24, 1.46, 1.72, 2.02, 2.12, 2.44, 2.48, 2.78, 3.56, 4.0, 4.16, 4.42],
    loud: 'AWZVKOWVUTYXVXVWWURDDEJSQPRMFJPRNEBECNOJNOPKPOQPNLGBAABAAAABRXWPDBHFEVTPKDDQODMLGSQQQROKHGTROMICDFJIHGHFBAAAAAAAAAAAAAGLQXSWVTQLPONTTWXNNLGDAHDAAA',
  },
  d7: {
    text: 'Yes, send it.',
    dur: 1.15,
    at: [0.0, 0.26, 0.5],
    loud: 'AJMTYZTMGLJILIVSRRPKSTPLCHIEGFCBAAA',
  },
  d8: {
    text: 'Done. It’s sent.',
    dur: 1.19,
    at: [0.0, 0.34, 0.7],
    loud: 'BMIWZVUVTTROIBAPOBLNKJQNMKHFCKEBAAAA',
  },
  k1: {
    text: 'Mark the two contracts as done.',
    dur: 1.98,
    at: [0.0, 0.26, 0.42, 0.58, 1.06, 1.4],
    loud: 'AJSXYYZXMDHDCTNBQNPURLBIJTSQPIKGPPNECCHMIPNILCKYUPNMLKJGBAAA',
  },
  k2: {
    text: 'Marked as done. You can still undo it.',
    dur: 2.33,
    at: [0.0, 0.42, 0.46, 0.84, 1.16, 1.28, 1.54, 1.86],
    loud: 'AAKSWYZWQEBAMRNJJBLQKJIHIIFAAAAAAAGPNEPUSPOKEOSROMIOPPPOHMMKJIHCAGDBAA',
  },
  k3: {
    text: 'Undo that, please.',
    dur: 1.39,
    at: [0.0, 0.38, 0.58],
    loud: 'ABOXXZYTPWXVUGWXVTMDHAEHQSQQONNMINKHIGCAAA',
  },
  k4: {
    text: 'It’s back on your list.',
    dur: 1.32,
    at: [0.0, 0.18, 0.38, 0.56, 0.66],
    loud: 'AAQZPDNFAQURRPHEPRRONMKKNMKGFHIHIBGCAAAA',
  },
  k5: {
    text: 'Open the onboarding pilot.',
    dur: 1.77,
    at: [0.0, 0.26, 0.44, 1.04],
    loud: 'AFVXZSECFPQSRPQLEORRSSPGOPRHMMMLFDHKQQOOLLMKGBEKJGCAAA',
  },
  k6: {
    text: 'Opening it. I’ll come with you: only you will hear me.',
    dur: 3.05,
    at: [0.0, 0.38, 0.68, 1.18, 1.28, 1.44, 1.7, 2.14, 2.3, 2.42, 2.6],
    loud: 'AALYYVJAGYRUTSQOOPIASMEAAAAAACYZYQCGJMTXTVVRDEFMLKIJGBBAAABXYWVWXVVSPRUKOQJFFOQPNLJHGFFEBAAA',
  },
  k7: {
    text: 'It’s too late to undo it: everyone in the project sees it as done.',
    dur: 3.8,
    at: [0.0, 0.14, 0.28, 0.58, 0.74, 1.04, 1.56, 1.96, 2.24, 2.28, 2.64, 2.96, 3.16, 3.26],
    loud: 'ARWEKPJCOIUSPMTTSPJBALFOHKOOPPNELPMKKIFCBBAAAAAAAAAAASYZLJTUTRVWTUTSRPCDDJQPPMFIKOMDBHJJJOOQNJMNKOLHICHQKIGEFGDAAA',
  },
  pr1: {
    text: 'What’s waiting on me here?',
    dur: 1.49,
    at: [0.0, 0.26, 0.44, 0.76, 0.86],
    loud: 'AJLUYTFHRKESZVTMDNKONOOONNOMGEKOOQPNMJHECBAAA',
  },
  pr2: {
    text: 'Three things. First, hand the checklist to the new admin: another task can’t begin without it. Then try the new help panel, and send Ana the two contracts.',
    dur: 9.94,
    at: [
      0.0, 0.33, 0.92, 1.45, 1.73, 1.96, 2.5, 2.67, 2.9, 3.13, 3.51, 3.95, 4.23, 4.56, 4.89, 5.32, 5.7, 5.98, 6.21,
      6.44, 6.67, 6.95, 7.49, 7.71, 7.99, 8.22, 8.45, 8.68,
    ],
    loud: 'AABEKQSRSKBCTROLJIJMJHKKEAAAAAAAAAAAABCDSZVSQMILKGGCAABCESUUUUSSKDMKOQJACJONKGJJBLMHNRQRQQNHMLLNHCIIGGGJJCAAAAAAAAAAAALUWUVWQOURJHKHJQQQPKLLGAAGDHSQOIEDGQKEFSQPONNMMGBNOPQOHKHFBCDAAAAAAAAAAAAAAAFKTXWWWQMHMTTTTSISUUVUTPIHLUTOCABFILKKIKKKKKHCAAISUOROMUTTWURMKPQSRSSKIREBOHNSMCFENNOOMHGGJJGEDAAEIKKFAAA',
  },
  pr3: {
    text: 'And where’s the report on support tickets?',
    dur: 2.24,
    at: [0.0, 0.18, 0.46, 0.5, 0.78, 1.1, 1.36],
    loud: 'AEQTUTNQWZYVNMGDQMNSMBDDJRRQOGLINMMLKLKJBDGOPOICFJLKCGILKGBBHIIGCAAA',
  },
  pr4: {
    text: 'Here it is. Support tickets in the pilot: 41 tickets, three themes.',
    dur: 4.65,
    at: [0.0, 0.16, 0.28, 0.68, 1.14, 1.52, 1.76, 1.82, 2.48, 2.94, 3.66, 3.82],
    loud: 'ABDMVUUUQQTTTRNKIKKGCAAAAAAABGLSOCEEVZSJCHJQLBLRJBKJOPNOGEGITPMKIJKLGABAAAAAAAAAABCLWWVQRQRPPWTRSPKFOHBKNMGBHKJDAAGJPRPPEBAMSSPKIHHGGHJIFAAA',
  },
  k8: {
    text: 'Which one?',
    dur: 0.83,
    at: [0.0, 0.22],
    loud: 'EROXZQDMNIGPROMKJKJEBAAAA',
  },
  k9: {
    text: 'I can’t mark that one from here. Shall I open it where it is?',
    dur: 3.31,
    at: [0.0, 0.14, 0.46, 0.62, 0.86, 1.04, 1.22, 1.64, 1.98, 2.14, 2.46, 2.54, 2.68, 2.8],
    loud: 'AANTQCGIFNUQPGIUVTRPGCDAJTOPSHFOONKEELLMHELIHGGIBAAAAAAAAAHNQWSXVULBNXZPCEVVUKGMPONOOKQPMJGFGOPOIBAA',
  },
} as const satisfies Readonly<Record<string, Line>>
export type LineId = keyof typeof LINES
