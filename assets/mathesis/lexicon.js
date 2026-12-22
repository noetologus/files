/* U3VE Mathesis · Phase 1 lexicon and hypergraph.
   Deterministic, language-tolerant (EN/RU/NL) extraction of entities, relations,
   qualities and evidence. No network, no eval, no random. The output is a
   source-attributed hypergraph, not a claim of truth. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var STOP = Object.create(null);
  ("a an the and or but if then else of in on at to from by for with without into over under between among through during before after above below "
    + "is are was were be been being has have had do does did this that these those it its as not no nor so than too very can could may might must shall should will would "
    + "и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем сказать всех никогда сегодня можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между")
    .split(/\s+/).forEach(function (w) { if (w) STOP[w] = 1; });
  ("de het een van en is wordt worden door met voor op dat die niet als bij om te zijn heeft hebben kan kunnen moet moeten vanuit tussen zonder over onder deze dit er ook maar of aan naar uit per tot sinds tijdens binnen buiten tegen langs boven beneden")
    .split(/\s+/).forEach(function (w) { if (w) STOP[w] = 1; });

  /* Pronouns are grammatical pointers, never domain variables. The list is
     deliberately closed: a possessive or demonstrative that survives becomes a
     fake Draft-bank symbol ("свой", "этот", "который"). */
  var PRONOUN = Object.create(null);
  ("я ты он она оно мы вы они меня тебя его ее её нас вас их мне тебе ему ей нам вам им мной тобой ним ней нами вами ними "
    + "себя себе собой свой своя свое своё свои своего своей своих своим своими мой моя мое моё мои моего моей моих моим моими "
    + "твой твоя твое твои твоего твоей твоих твоим твоими ваш ваша ваше ваши вашего вашей ваших вашим вашими наш наша наше наши "
    + "нашего нашей наших нашим нашими этот эта это эти этого этой этих этим этими тот та то те того той тех тем теми такой такая такое такие такого такой таких таким такими "
    + "который которая которое которые которого которой которых которым которыми чей чья чье чьи весь вся все всё всего всей всех всем всеми каждый каждая каждое каждые "
    + "любой любая любое любые иной иная иное иные другой другая другое другие сам сама само сами самого самой самих "
    + "i you he she it we they me him her us them my your his its our their myself yourself himself herself itself ourselves themselves "
    + "this that these those who whom whose which what someone something anyone anything everyone everything nobody nothing each every all both either neither some any other another such")
    .split(/\s+/).forEach(function (w) { if (w) PRONOUN[w] = 1; });
  ("ik jij je hij zij ze wij we jullie hem haar ons hen hun mijn jouw zijn haar onze hun deze dit dat die welke wie wat elkaar zich men iemand iets niemand niets iedereen alles")
    .split(/\s+/).forEach(function (w) { if (w) PRONOUN[w] = 1; });

  /* Introductory/discourse markers. Multiword markers are stripped as phrases
     before tokenization; single words are rejected by the token filter. They
     are not physical or economic variables, so they must not reach the bank. */
  var INTRO_WORDS = Object.create(null);
  ("кстати итак впрочем напротив наоборот например следовательно однако вероятно безусловно разумеется пожалуй точнее вернее правда действительно конечно естественно очевидно несомненно определенно определённо вообще "
    + "in fact actually basically generally usually often sometimes perhaps maybe certainly clearly obviously presumably indeed meanwhile nevertheless nonetheless consequently overall")
    .split(/\s+/).forEach(function (w) { if (w) INTRO_WORDS[w] = 1; });
  ("eigenlijk feitelijk overigens trouwens bovendien daarom dus echter toch niettemin desondanks vervolgens tenslotte kortom meestal vaak soms misschien zeker duidelijk natuurlijk uiteraard")
    .split(/\s+/).forEach(function (w) { if (w) INTRO_WORDS[w] = 1; });

  var INTRO_PHRASES = [
    "в первую очередь", "в конечном счете", "в конечном счёте", "в некотором роде", "в известной степени", "в то же время",
    "с одной стороны", "с другой стороны", "иными словами", "другими словами", "иначе говоря", "таким образом",
    "на самом деле", "как правило", "в результате", "в частности", "в принципе", "по сути", "по крайней мере",
    "в конце концов", "кроме того", "более того", "тем не менее", "вместе с тем", "в общем", "в целом", "в итоге",
    "прежде всего", "главным образом", "в основном", "между тем", "при этом", "к сожалению", "к счастью",
    "по-видимому", "по-моему", "по-твоему", "по-нашему", "по-вашему", "так сказать", "в свою очередь",
    "as a result", "for example", "for instance", "in general", "in particular", "in principle", "in addition",
    "on the other hand", "in other words", "by the way", "of course", "first of all", "at least", "to be sure",
    "so to speak", "as such", "in short", "in sum", "in fact", "in turn", "at the same time",
    "over het algemeen", "in het algemeen", "in feite", "als gevolg", "met andere woorden", "aan de andere kant",
    "ten eerste", "ten minste", "ten slotte", "daarnaast", "bovendien", "trouwens", "overigens", "kortom",
    "met name", "in principe", "in dit geval", "in dat geval", "op dit moment"
  ].sort(function (a, b) { return b.length - a.length; });

  /* Neuter nouns ending in -о/-е would otherwise be read as adverbs. These are
     the high-frequency ones in the domains the studio is used for. */
  var NEUTER_NOUN = Object.create(null);
  ("поле время число слово тело дело множество количество качество вещество хозяйство право зерно место окно общество расстояние "
    + "значение состояние значение изменение решение условие требование ограничение потребление производство потребление "
    + "давление напряжение излучение оборудование управление развитие движение отношение свойство "
    + "топливо масло стекло железо золото серебро молоко волокно сырье сырьё")
    .split(/\s+/).forEach(function (w) { if (w) NEUTER_NOUN[w] = 1; });

  var NOUN_SUFFIX = /(ание|ение|ование|ирование|ость|есть|ство|ция|сия|изм|ист|тель|ник|чик|щик|ика|лог|граф|метр|ура|тура|ада|ота|ета|изнь|ие|ье)$/u;
  var NOUN_EN_SUFFIX = /(tion|sion|ness|ment|ity|ance|ence|ship|hood|ism|ist|ics|ology|graphy|metry|ing)$/;
  var NOUN_NL_SUFFIX = /(heid|iteit|atie|schap|dom|isme|istiek|logie|grafie|metrie)$/;
  /* Dutch words whose surface looks like a verb/plural but is a domain noun. */
  var NOUN_KEEP = Object.create(null);
  ("kosten prijs prijzen vraag aanbod omzet winst verlies verbruik productie capaciteit gegevens inkomsten uitgaven besparingen installatie")
    .split(/\s+/).forEach(function (w) { if (w) NOUN_KEEP[w] = 1; });

  /* Prepositions are separators for noun groups. They are kept in the internal
     token stream (unlike ordinary stop words) so "energy consumption in the
     workshop" cannot merge the workshop into the regulated quantity. */
  var PREPOSITION = Object.create(null);
  ("в во на при для от до после с со по из за под над между через без около вокруг к у о об обо of in on at to from by for with without into over under between among through during before after above below as per via van in op bij met voor door naar uit over onder tussen zonder tegen tijdens binnen buiten langs sinds boven beneden").split(/\s+/).forEach(function (w) { if (w) PREPOSITION[w] = 1; });

  var ADVERB = Object.create(null);
  ("жестко напрямую существенно строго сильно резко значительно непосредственно практически буквально фактически hard directly significantly substantially strictly strongly greatly dramatically aanzienlijk substantieel strikt sterk enorm dramatisch praktisch letterlijk feitelijk eigenlijk").split(/\s+/).forEach(function (w) { if (w) ADVERB[w] = 1; });

  var ATTRIBUTION = /(отмечает|отмечают|подчеркнул|подчеркнула|подчеркнули|заявил|заявила|заявили|указал|указала|указано|предупредил|предупредила|сообщил|сообщила|сообщает|говорит|пишет|zegt|zeggen|meldt|melden|stelt|stellen|benadrukt|benadrukken|waarschuwt|waarschuwen|volgens|states?|notes?|points? out|said|says|reported|reports|warned|warns)/i;
  function isMetadataTerm(w) {
    var s = lower(w);
    return /^(источник|source|bron|аналитик|analyst|analist|эксперт|expert|директор|director|directeur|менеджер|manager|топ-?менеджер|top-?manager|ceo|спикер|speaker|woordvoerder|представитель|spokesperson|чиновник|official|пресс-?служб|press-?service|пресс|press|протокол|protocol|тендер|tender|aanbesteding|документ|document|rapport|фото|photo|copyright|reuters|интерфакс|тасс|цитат|quote|корреспондент|correspondent|обозреватель|columnist)/.test(s);
  }

  var VERB = Object.create(null);
  ("affect affects affected drive drives driven cause causes caused produce produces produced generate generates generated create creates created "
    + "increase increases increased decrease decreases decreased reduce reduces reduced improve improves improved worsen worsens worsened "
    + "enable enables enabled block blocks blocked limit limits limited constrain constrains constrained require requires required need needs needed "
    + "use uses used consume consumes consumed supply supplies supplied provide provides provided flow flows flowed transfer transfers transferred "
    + "store stores stored hold holds held contain contains contained include includes included comprise comprises comprised compose composes composed "
    + "has have had is are was were become becomes became lead leads led support supports supported prevent prevents prevented allow allows allowed "
    + "control controls controlled measure measures measured observe observes observed report reports reported target targets targeted "
    + "влияет влияют влиял вызывает вызывают вызвал производит производят произвел создает создают создал увеличивает увеличивают уменьшает уменьшают "
    + "снижает снижают повышает повышают улучшает улучшают ухудшает блокирует ограничивает требует требуют использует используют потребляет потребляют "
    + "поставляет поставляют обеспечивает обеспечивают течет текут передает передают хранит хранят содержит включает включают состоит "
    + "является являются был была было были становится становятся ведет ведут поддерживает поддерживают предотвращает позволяет контролирует "
    + "измеряет наблюдает сообщает нацелен растет растут падает падают "
    + "beïnvloedt beïnvloeden veroorzaakt veroorzaken produceert produceren genereert genereren creëert creëren "
    + "verhoogt verhogen verlaagt verlagen vermindert verminderen verbetert verbeteren verslechtert verslechteren "
    + "beperkt beperken blokkeert blokkeren vereist vereisen gebruikt gebruiken consumeert consumeren levert leveren "
    + "stroomt stromen draagt overdragen slaat opslaan bevat bevatten omvat omvatten bestaat bestaan heeft hebben is zijn wordt worden "
    + "leidt leiden ondersteunt ondersteunen voorkomt voorkomen staat toestaan controleert controleren meet meten observeert observeren "
    + "rapporteert rapporteren richt richten stijgt stijgen daalt dalen bepaalt bepalen verklaart verklaren drijft drijven "
    + "equals equal balances matches равно равняется соответствует соответствуют")
    .split(/\s+/).forEach(function (w) { if (w) VERB[w] = 1; });

  var ADJ = Object.create(null);
  ("new old high low large small big little long short fast slow strong weak hot cold warm cool full empty open closed primary secondary "
    + "critical important available stable unstable efficient inefficient renewable fossil digital physical economic social environmental "
    + "maximum minimum total partial local global internal external positive negative neutral linear nonlinear deterministic stochastic "
    + "новый старый высокий низкий большой маленький длинный короткий быстрый медленный сильный слабый горячий холодный теплый "
    + "критический важный доступный стабильный нестабильный эффективный неэффективный возобновляемый цифровой физический экономический "
    + "социальный экологический максимальный минимальный общий частичный локальный глобальный внутренний внешний положительный отрицательный "
    + "целый цельный финансовый денежный логистический абстрактный рыночный производственный операционный "
    + "nieuw nieuwe hoog hoge laag lage groot grote klein kleine lang lange kort korte snel snelle sterk sterke zwak zwakke "
    + "heet koud warm koel vol leeg open gesloten primair secundair kritiek belangrijk beschikbaar stabiel onstabiel efficiënt inefficiënt "
    + "hernieuwbaar fossiel digitaal fysiek economisch sociaal ecologisch maximaal minimaal totaal gedeeltelijk lokaal globaal intern extern "
    + "positief negatief neutraal lineair niet-lineair deterministisch stochastisch financieel logistiek abstract operationeel")
    .split(/\s+/).forEach(function (w) { if (w) ADJ[w] = 1; });

  function adjStem(w) {
    return String(w || "").replace(/(ыми|ими|ого|его|ому|ему|ых|их|ый|ий|ой|ая|яя|ое|ее|ые|ие|ым|им|ую|юю|ей|ою|ею)$/u, "") || String(w || "");
  }
  var ADJ_STEM = Object.create(null);
  Object.keys(ADJ).forEach(function (w) { ADJ_STEM[adjStem(w)] = 1; });

  var POSITIVE = /(increase|improve|grow|drive|enable|support|produce|generate|create|boost|raise|gain|benefit|reduce cost|save|verhoog|verhoogt|verhogen|verbeter|groeit|groei|stijg|stijgt|stimuleer|ondersteun|produceer|genereer|creëer|bespaar|увелич|улучш|раст[её]т|растут|раст|повыша|повышает|повышают|возраста|прирост|созда|производ|поддерж|позвол|выигр|эконом|формиру|определя|усилив)/i;
  var NEGATIVE = /(decrease|reduce|inhibit|block|limit|damage|cost|consume|erode|worsen|prevent|lose|risk|verlaag|verlaagt|verlagen|verminder|beperk|blokkeer|verslechter|daalt|daal|risico|verbruik|verlies|сниж|снижает|снижают|уменьш|уменьшает|уменьшают|сокращ|пада|падает|падают|блок|огранич|ухудш|тормоз|препятств|разруш|потреб|риск|потер|стоит)/i;
  var DEFINITION = /^(is|are|was|were|means|equals|balances|matches|defines|refers|betekent|gelijk|evenaart|vertegenwoordigt|является|означает|равно|равняется|соответствует|определяет)$/i;
  var COMPOSITION = /^(has|have|includes|contains|comprises|consists|bevat|bevatten|omvat|omvatten|bestaat|heeft|hebben|включает|содержит|состоит|имеет)$/i;
  var CONSTRAINT = /(require|need|must|limit|cap|constraint|vereist|moet|beperkt|limiet|maximum|minimum|voorwaarde|треб|нужн|долж|огранич|ограничивает|ограничивают|лимит|лимитирует|сдержива|фиксиру|задает|задаёт)/i;
  /* A self-loop is legal only when the sentence says so explicitly. */
  var RECURRENT = /(автокаталит|рекуррент|рекурсив|самоусил|самовоспроиз|самоподдерж|обратн\p{L}*\s+связ|петл|циклическ|замкнут\p{L}*\s+контур|feedback\s+loop|terugkoppeling|zelfversterkend|autocatalytisch|recursief|positieve\s+feedback|vicieuze\s+cirkel|reinforc|self[-\s]?refer|autocatal|recursi|positive\s+feedback|vicious\s+circle|virtuous\s+circle)/iu;

  var MAX_SENTENCES = 400;
  var MAX_TERMS = 500;
  var MAX_RELATIONS = 800;

  function clean(s) {
    return String(s == null ? "" : s).replace(/\u00a0/g, " ").replace(/[“”„«»]/g, '"').trim();
  }
  function lower(s) { return clean(s).toLowerCase(); }
  function isStop(w) { return !!STOP[w]; }
  function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function slug(s, fb) {
    var out = lower(s).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
    return out || (fb || "term");
  }
  function uniq(list) {
    var seen = Object.create(null), out = [];
    list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  /* Remove source tags, protocol/tender labels and speech attribution before
     any lexical or causal analysis. The removed material is returned as
     provenance, not as domain evidence. */
  function preprocess(text) {
    var src = clean(text), provenance = [];
    function keep(kind, raw) {
      raw = String(raw || "").replace(/\s+/g, " ").trim();
      if (raw) provenance.push({ kind: kind, text: raw.slice(0, 240) });
      return " ";
    }
    src = src.replace(/\[[^\]]{0,300}\]/g, function (m) { return keep("source-tag", m); });
    src = src.replace(/\((?:[^()]{0,120}(?:источник|source|фото|photo|протокол|protocol|тендер|tender|документ|document|©|copyright)[^()]{0,120})\)/giu,
      function (m) { return keep("source-tag", m); });
    src = src.split(/\r?\n/).map(function (line) {
      if (/^\s*(?:источник|source|фото|photo|протокол|protocol|тендер|tender|документ|document|©|copyright|№|no\.?)\s*[:№#-]/iu.test(line) ||
          /^\s*(?:протокол|protocol|тендер|tender|документ|document)\s+(?:no\.?|№|#)\s*[\w-]+/iu.test(line)) {
        return keep("metadata-line", line);
      }
      return line;
    }).join("\n");
    var attr = "(?:отмечает|отмечают|подчеркнул|подчеркнула|подчеркнули|заявил|заявила|заявили|указал|указала|указано|предупредил|предупредила|сообщил|сообщила|сообщает|говорит|пишет|states?|notes?|points? out|said|says|reported|reports|warned|warns)";
    src = src.replace(new RegExp("(^|[.!?]\\s*)(?:[А-ЯA-Z][\\p{L}\\s-]{0,60}?)\\s+" + attr + "\\s*(?:[,;:]|—|–|-)?\\s*(?:что|that)?\\s*", "iu"),
      function (m, lead) { keep("attribution", m); return lead; });
    src = src.replace(/(^|[.!?]\s*)(?:по словам|по данным|по информации|согласно|according to|as reported by|as per)\s+[^,]{1,100},\s*/iu,
      function (m, lead) { keep("attribution", m); return lead; });
    src = src.replace(/([»"])\s*[,;]?\s*[—–-]\s*(?:отмечает|отмечают|подчеркнул|подчеркнула|подчеркнули|заявил|заявила|заявили|указал|указала|указано|предупредил|предупредила|сообщил|сообщила|сообщает|states?|notes?|points? out|said|says|reported|reports|warned|warns)(?=\s|$|[.,!?])[^.!?]*/giu,
      function (m, quote) { keep("attribution", m); return quote; });
    src = src.replace(/[,;]?\s*[—–-]\s*(?:отмечает|отмечают|подчеркнул|подчеркнула|подчеркнули|заявил|заявила|заявили|указал|указала|указано|предупредил|предупредила|сообщил|сообщила|сообщает|states?|notes?|points? out|said|says|reported|reports|warned|warns)(?=\s|$|[.,!?])[^.!?]*/giu,
      function (m) { return keep("attribution", m); });
    /* Discourse markers are not variables. Multiword markers are removed here,
       before tokenization, so "в итоге" cannot leave the noun "итог" behind. */
    INTRO_PHRASES.forEach(function (phrase) {
      var re = new RegExp("(^|[\\s,;:—–-])" + escapeRe(phrase).replace(/\s+/g, "\\s+") + "(?=$|[\\s,;:.!?—–-])", "giu");
      src = src.replace(re, function (m, lead) { keep("discourse-marker", m); return lead + " "; });
    });
    src = src.replace(/\s+/g, " ").replace(/\s+([,.!?;:])/g, "$1").replace(/([.!?])\s*([.!?])/g, "$1").replace(/^[\s,;:—–-]+/, "").trim();
    return { text: src, provenance: provenance };
  }

  function groupBefore(tags, vi) {
    var out = [];
    for (var i = vi - 1; i >= 0; i--) {
      var k = tags[i].kind;
      if (k === "preposition") break;
      if (k === "noun" || k === "adjective") out.unshift(i);
      else if (k === "adverb") continue;
      else break;
    }
    return out;
  }
  function groupAfter(tags, vi) {
    var out = [];
    for (var j = vi + 1; j < tags.length; j++) {
      var k = tags[j].kind;
      if (k === "preposition") break;
      if (k === "noun" || k === "adjective") out.push(j);
      else if (k === "adverb") continue;
      else break;
    }
    return out;
  }
  function headNounIndex(tags, group) {
    var nouns = group.filter(function (i) { return tags[i].kind === "noun"; });
    if (!nouns.length) return -1;
    /* Russian genitive chains ("износ шнеков", "цена газа") are headed by the
       first noun. English compounds ("grid demand") remain right-headed. */
    var cyr = nouns.some(function (i) { return /[\u0400-\u04FF]/.test(tags[i].w); });
    return cyr ? nouns[0] : nouns[nouns.length - 1];
  }
  function headOfPhrase(text) {
    var words = clean(text).split(/\s+/).filter(Boolean);
    var nouns = words.filter(function (w) {
      var l = lower(w);
      return kindOf(l, null) === "noun" && !isStop(l) && !isMetadataTerm(l) && !isPronoun(l) && !isIntro(l);
    });
    if (!nouns.length) return "";
    return /[\u0400-\u04FF]/.test(text) ? nouns[0] : nouns[nouns.length - 1];
  }

  function sentences(text) {
    var raw = clean(text).replace(/\r/g, "\n");
    var parts = raw.split(/(?<=[.!?;])\s+|\n+/);
    var out = [];
    parts.forEach(function (p) {
      p = p.trim();
      if (p.length < 3) return;
      out.push({ id: "s" + (out.length + 1), text: p });
      if (out.length >= MAX_SENTENCES) return;
    });
    return out;
  }

  function tokens(text) {
    var raw = lower(text).match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) || [];
    return raw.filter(function (w) {
      return w.length > 1 && !isStop(w) && !isMetadataTerm(w) && !isPronoun(w) && !isIntro(w);
    });
  }
  function lexTokens(text) {
    var raw = lower(text).match(/[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) || [];
    return raw.filter(function (w) {
      if (isMetadataTerm(w)) return false;
      if (PREPOSITION[w]) return true;
      if (isPronoun(w) || isIntro(w)) return false;
      return w.length > 1 && !isStop(w);
    });
  }

  function isPronoun(w) { return !!PRONOUN[w]; }
  function isIntro(w) { return !!INTRO_WORDS[w]; }
  function isNounSuffix(w) {
    return !!NOUN_KEEP[w] || NOUN_SUFFIX.test(w) || NOUN_EN_SUFFIX.test(w) || NOUN_NL_SUFFIX.test(w) || !!NEUTER_NOUN[w];
  }
  function isAdjective(w) {
    if (ADJ[w] || ADJ_STEM[adjStem(w)]) return true;
    if (/(ical|ive|ous|able|ible|ful|less|al|ic|ish|isch|lijk|ief|aal|air|eel|iek|ig)$/.test(w) && w.length > 4) return true;
    /* Unambiguous strong endings. -ий is excluded because nouns such as
       "санаторий" and "сценарий" share it; the productive adjective suffixes
       below cover "последний" and "экономический". */
    if (/(ый|ая|яя|ое|ее|ые|ие|ую|юю)$/.test(w)) return true;
    if (/(ский|цкий|ской|ская|ское|ские|ной|ная|ное|ные|ний|няя|нее|ние|ого|его|ыми|ими|ых|их)$/.test(w)) return true;
    /* Oblique endings are shared with nouns: "газом" is a noun, "целом" is an
       adjective only because "цел" is a known adjective stem. */
    if (/(ой|ый|ий|ым|им|ом|ем|ей|ою|ею|ому|ему)$/.test(w) && ADJ_STEM[adjStem(w)]) return true;
    return false;
  }
  function isAdverb(w) {
    if (ADVERB[w] || INTRO_WORDS[w]) return true;
    if (/(ly|lijks|lijk)$/.test(w) && w.length > 4) return true;
    /* "по-новому" is an adverb; bare -ому/-ему is not, because "систему" ends
       in the same letters and is a noun. */
    if (/^по-.*(ски|цки|ому|ему)$/.test(w)) return true;
    if (/(ски|цки)$/.test(w) && w.length > 4) return true;
    /* Russian adverbs in -о/-е, but only when the word is not a neuter noun.
       Without this guard "количество" and "поле" disappear from the model. */
    if (/[ое]$/.test(w) && w.length > 3 && !isNounSuffix(w) && !NEUTER_NOUN[w]) return true;
    return false;
  }
  function isVerb(w) {
    if (VERB[w]) return true;
    if (/(ize|ise|ify|ate|en|ing|ed)$/.test(w) && w.length > 5) return true;
    if (/(ать|ять|еть|ить|ыть|овать|ировать|ться|тся|ет|ют|ит|ат|ял|ла|ло|ли|ал|ала|ало|али)$/.test(w) && w.length > 3) return true;
    return false;
  }
  /* Same lemma or same conservative stem: "газ" / "газа", "рост" / "растет"
     are one root. A relation between them is a self-reference, not a causal
     edge, unless the sentence explicitly describes recurrence. */
  function rootOf(w) {
    var s = String(w || "").toLowerCase();
    if (NOMINATIVE_KEEP[s] || NOUN_KEEP[s]) return s;
    if (NEUTER_NOUN[s] || NOUN_SUFFIX.test(s) || NOUN_EN_SUFFIX.test(s) || NOUN_NL_SUFFIX.test(s)) s = lemma(s);
    return s.replace(/(ами|ями|ов|ев|ей|ах|ях|ам|ям|ом|ем|ой|ый|ий|ая|яя|ое|ее|ые|ие|ого|его|ому|ему|ых|их|ыми|ими|ую|юю|а|я|у|ю|е|ы|и|ь)$/u, "") || s;
  }
  function sameRoot(a, b) {
    var ra = rootOf(a), rb = rootOf(b);
    if (!ra || !rb) return false;
    if (ra === rb) return true;
    var n = Math.min(ra.length, rb.length);
    return n >= 4 && (ra.slice(0, n) === rb.slice(0, n) || ra.indexOf(rb) === 0 || rb.indexOf(ra) === 0);
  }
  /* Nominative nouns that happen to end in a case-looking suffix. Without
     this guard "объем" becomes "объ" and "прием" becomes "при". */
  var NOMINATIVE_KEEP = Object.create(null);
  ("объем объём прием приём подъем подъём заем заём наем наём крем терем гарем").split(/\s+/).forEach(function (w) { NOMINATIVE_KEEP[w] = 1; });
  function lemma(w) {
    var s = String(w || "");
    if (NOMINATIVE_KEEP[s] || NOUN_KEEP[s]) return s;
    if (/(ies)$/.test(s) && s.length > 4) return s.slice(0, -3) + "y";
    if (/(ses|xes|zes|ches|shes)$/.test(s)) return s.slice(0, -2);
    if (/(s)$/.test(s) && s.length > 3 && !/(ss|us|is)$/.test(s)) return s.slice(0, -1);
    if (/(ами|ями|ов|ев|ей|ах|ях|ам|ям|ом|ем|ой|ый|ий|ая|ое|ые|ого|а|я|у|ю|е|ы|и|ь)$/u.test(s) && s.length > 3) {
      return s.replace(/(ами|ями|ов|ев|ей|ах|ях|ам|ям|ом|ем|ой|ый|ий|ая|ое|ые|ого|а|я|у|ю|е|ы|и|ь)$/u, "") || s;
    }
    return s;
  }
  function kindOf(w, next) {
    if (PREPOSITION[w]) return "preposition";
    if (isPronoun(w)) return "pronoun";
    if (isIntro(w)) return "intro";
    /* A productive noun suffix outranks the -о/-е adverb test, otherwise
       "количество" and "решение" vanish from the ontology. */
    if (isNounSuffix(w) && !isVerb(w)) return "noun";
    if (NOUN_KEEP[w]) return "noun";
    /* `operating cost` is an adjective phrase, not a relation. A participle
       immediately followed by a noun is treated as a quality. */
    if (isVerb(w) && next && !isVerb(next) && !isAdjective(next) && !isAdverb(next) && /(ing|ed)$/.test(w)) return "adjective";
    if (isVerb(w)) return "verb";
    if (isAdjective(w)) return "adjective";
    if (isAdverb(w)) return "adverb";
    return "noun";
  }
  function polarity(verb) {
    var v = lower(verb);
    if (NEGATIVE.test(v)) return -1;
    if (POSITIVE.test(v)) return 1;
    return 0;
  }
  function mechanism(verb) {
    var v = lower(verb);
    if (DEFINITION.test(v)) return "definition";
    if (COMPOSITION.test(v)) return "composition";
    if (CONSTRAINT.test(v)) return "constraint";
    if (NEGATIVE.test(v)) return "negative-influence";
    if (POSITIVE.test(v)) return "positive-influence";
    return "association";
  }

  function analyze(text, opts) {
    opts = opts || {};
    var prepared = preprocess(text);
    var sents = sentences(prepared.text);
    var terms = Object.create(null);
    var relations = [], hyperedges = [], diagnostics = [];
    var relationId = 0;

    function termId(l) {
      var base = slug(l, "entity");
      var id = base, n = 2;
      while (terms[id] && terms[id].label !== l) id = base + "-" + (n++);
      return id;
    }
    function ensureTerm(label, sentId) {
      /* The Draft bank admits nouns only. The check is on the surface form,
         before lemmatisation, because a lemma can hide an adjective ending. */
      var surface = lower(label);
      if (!surface || isStop(surface) || isMetadataTerm(surface) || kindOf(surface, null) !== "noun") return null;
      var l = lemma(label);
      /* Callers pass tokens already classified as nouns. Re-testing the stem
         here rejected Russian nouns such as "дзета" (lemma "дзет" matches the
         verb ending -ет), which broke every long causal chain at that link. */
      if (!l || isStop(l) || isMetadataTerm(l)) return null;
      var id = termId(l);
      if (!terms[id]) {
        if (Object.keys(terms).length >= MAX_TERMS) return null;
        terms[id] = {
          id: id, label: l, surface: label, kind: "entity", count: 0,
          attributes: Object.create(null), sentences: [], synonyms: []
        };
      }
      terms[id].count++;
      if (sentId && terms[id].sentences.indexOf(sentId) < 0) terms[id].sentences.push(sentId);
      return terms[id];
    }
    function addAttribute(term, attr, sentId) {
      if (!term || !attr) return;
      term.attributes[attr] = (term.attributes[attr] || 0) + 1;
      if (sentId && term.sentences.indexOf(sentId) < 0) term.sentences.push(sentId);
    }

    sents.forEach(function (sent) {
      var raw = lexTokens(sent.text);
      if (!raw.length) return;
      var tags = raw.map(function (w, i) { return { w: w, lemma: lemma(w), kind: kindOf(w, raw[i + 1]) }; });
      var nounIdx = [], verbIdx = [];
      tags.forEach(function (t, i) { if (t.kind === "noun") nounIdx.push(i); else if (t.kind === "verb") verbIdx.push(i); });

      /* A noun may be preceded by adjectives; attach those adjectives to the
         noun, not to the sentence. This is the quality layer the user asked to
         keep outside the sparse object graph. */
      nounIdx.forEach(function (i) {
        var t = ensureTerm(tags[i].w, sent.id);
        if (!t) return;
        for (var j = i - 1; j >= 0 && j >= i - 2; j--) {
          if (tags[j].kind === "adjective") addAttribute(t, tags[j].lemma, sent.id);
          else if (tags[j].kind !== "noun") break;
        }
      });

      verbIdx.forEach(function (vi) {
        var verb = tags[vi];
        if (ATTRIBUTION.test(verb.w)) return;
        var leftGroup = groupBefore(tags, vi), rightGroup = groupAfter(tags, vi);
        var left = headNounIndex(tags, leftGroup), right = headNounIndex(tags, rightGroup);
        /* Russian genitive chains are left-headed (`износ шнеков`); English
           noun compounds stay right-headed (`grid demand`). Prepositions end
           the group, so `energy consumption in the workshop` cannot absorb
           the workshop into the regulated quantity. */
        var subj = left >= 0 ? ensureTerm(tags[left].w, sent.id) : null;
        var obj = right >= 0 ? ensureTerm(tags[right].w, sent.id) : null;
        if (!subj && !obj) return;
        var attrs = [], advs = [];
        if (left >= 0) for (var a = left - 1; a >= 0 && a >= left - 2; a--) if (tags[a].kind === "adjective") attrs.push(tags[a].lemma);
        if (right >= 0) for (var b = right - 1; b > vi; b--) if (tags[b].kind === "adverb") advs.push(tags[b].lemma);
        var rel = {
          id: "r" + (++relationId), verb: verb.w, surface: verb.w,
          subject: subj ? subj.id : null, object: obj ? obj.id : null,
          subjectLabel: subj ? subj.label : null, objectLabel: obj ? obj.label : null,
          polarity: polarity(verb.w), mechanism: mechanism(verb.w),
          qualities: uniq(attrs), circumstances: uniq(advs),
          sentence: sent.id, evidence: sent.text.slice(0, 240), confidence: 0.62
        };
        if (rel.mechanism === "definition" || rel.mechanism === "composition") rel.confidence = 0.74;
        if (!subj || !obj) rel.confidence = Math.min(rel.confidence, 0.42);
        /* "Газ увеличивает газа" is a morphological echo, not a causal claim.
           The same root on both sides of one verb becomes x = f(..., x) in the
           bank, so it is dropped unless the sentence explicitly says the loop
           is autocatalytic/recurrent. */
        if (subj && obj && (subj.id === obj.id || sameRoot(subj.label, obj.label)) && !RECURRENT.test(sent.text)) {
          diagnostics.push({
            severity: "warn", code: "lexicon.self-reference",
            message: "Dropped self-reference '" + subj.label + " " + verb.w + " " + obj.label + "' in " + sent.id + "; a same-root relation needs an explicit recurrence cue.",
            sentence: sent.id
          });
          return;
        }
        if (relations.length < MAX_RELATIONS) relations.push(rel);
        hyperedges.push({
          id: "h" + hyperedges.length,
          relation: rel.id, subject: rel.subject, object: rel.object,
          verb: rel.verb, qualities: rel.qualities, circumstances: rel.circumstances,
          sentence: sent.id
        });
        if (subj && obj) {
          subj.attributes["__rel_" + rel.verb] = (subj.attributes["__rel_" + rel.verb] || 0) + 1;
          obj.attributes["__rel_" + rel.verb] = (obj.attributes["__rel_" + rel.verb] || 0) + 1;
        }
      });
    });

    /* Bipartite sparse object graph: entity -> entity, with the verb kept as an
       edge label. The matrix is stored twice: as an adjacency list for O(degree)
       traversal and as a coordinate list for linear-algebra consumers. */
    var nodes = Object.keys(terms).sort();
    var index = Object.create(null);
    nodes.forEach(function (id, i) { index[id] = i; });
    var adjacency = Object.create(null);
    nodes.forEach(function (id) { adjacency[id] = []; });
    var coo = [], seen = Object.create(null);
    relations.forEach(function (r) {
      if (!r.subject || !r.object || r.subject === r.object) return;
      var key = r.subject + "\u0000" + r.object;
      if (!seen[key]) { seen[key] = { subject: r.subject, object: r.object, verbs: [], weight: 0 }; coo.push(seen[key]); }
      seen[key].verbs = uniq(seen[key].verbs.concat([r.verb]));
      seen[key].weight++;
    });
    coo.forEach(function (e) {
      adjacency[e.subject].push({ to: e.object, weight: e.weight, verbs: e.verbs });
      adjacency[e.object].push({ to: e.subject, weight: e.weight, verbs: e.verbs });
    });
    Object.keys(adjacency).forEach(function (k) {
      adjacency[k].sort(function (a, b) { return b.weight - a.weight || a.to.localeCompare(b.to); });
    });

    var kinds = { noun: 0, verb: 0, adjective: 0, adverb: 0 };
    nodes.forEach(function (id) { kinds.noun += terms[id].count; });
    relations.forEach(function (r) {
      kinds.verb += 1;
      kinds.adjective += r.qualities.length;
      kinds.adverb += r.circumstances.length;
    });
    if (!nodes.length) diagnostics.push({ severity: "warn", code: "lexicon.empty", message: "No domain nouns were extracted. Add descriptive prose or a term list." });
    if (!relations.length) diagnostics.push({ severity: "warn", code: "lexicon.no-relations", message: "No subject-verb-object triples were found. The ontology will contain entities but no relations." });

    return {
      schema: "u3ve.lexicon/1.0", text: prepared.text, sentences: sents,
      provenance: prepared.provenance,
      terms: terms, relations: relations, hyperedges: hyperedges,
      matrix: { nodes: nodes, index: index, adjacency: adjacency, coo: coo, nnz: coo.length },
      counts: { sentences: sents.length, terms: nodes.length, relations: relations.length, hyperedges: hyperedges.length, edges: coo.length, kinds: kinds },
      diagnostics: diagnostics
    };
  }

  U.MathesisLexicon = {
    analyze: analyze, preprocess: preprocess, sentences: sentences, tokens: tokens, lexTokens: lexTokens, lemma: lemma,
    headOfPhrase: headOfPhrase, isMetadataTerm: isMetadataTerm,
    isAdjective: isAdjective, isAdverb: isAdverb, isPronoun: isPronoun, isIntro: isIntro,
    isNounSuffix: isNounSuffix, sameRoot: sameRoot, rootOf: rootOf,
    isRecurrent: function (text) { return RECURRENT.test(String(text || "")); },
    classify: function (w, next) { return kindOf(String(w || "").toLowerCase(), next ? String(next).toLowerCase() : null); },
    polarity: polarity, mechanism: mechanism, version: "u3ve.lexicon/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);
