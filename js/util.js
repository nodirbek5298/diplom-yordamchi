/* Umumiy yordamchi funksiyalar va til matnlari */
'use strict';

const $ = id => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* localStorage bilan xavfsiz ishlash (yashirin rejim va to'lgan xotirada yiqilmaydi) */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* e'tiborsiz */ } }
};

/* Tanlangan tilga bog'liq matnlar: 0 lotin, 1 kirill, 2 rus, 3 ingliz */
const LANG = {
  ai:   [`o'zbek tilida (lotin)`, `ўзбек тилида (кирилл)`, `rus tilida`, `ingliz tilida`],
  table:[(n, t) => `${n}-jadval. ${t}`, (n, t) => `${n}-жадвал. ${t}`, (n, t) => `Таблица ${n}. ${t}`, (n, t) => `Table ${n}. ${t}`],
  chart:[(n, t) => `${n}-diagramma. ${t}`, (n, t) => `${n}-диаграмма. ${t}`, (n, t) => `Диаграмма ${n}. ${t}`, (n, t) => `Figure ${n}. ${t}`],
  src:  [`Manba: muallif ishlanmasi`, `Манба: муаллиф ишланмаси`, `Источник: разработка автора`, `Source: author's own work`],
  intro:[`KIRISH`, `КИРИШ`, `ВВЕДЕНИЕ`, `INTRODUCTION`],
  chap: [n => `${n}-BOB.`, n => `${n}-БОБ.`, n => `ГЛАВА ${n}.`, n => `CHAPTER ${n}.`],
  concl:[`XULOSA`, `ХУЛОСА`, `ЗАКЛЮЧЕНИЕ`, `CONCLUSION`],
  recs: [`TAKLIF VA TAVSIYALAR`, `ТАКЛИФ ВА ТАВСИЯЛАР`, `ПРЕДЛОЖЕНИЯ И РЕКОМЕНДАЦИИ`, `RECOMMENDATIONS`],
  refs: [`FOYDALANILGAN ADABIYOTLAR`, `ФОЙДАЛАНИЛГАН АДАБИЁТЛАР`, `СПИСОК ЛИТЕРАТУРЫ`, `REFERENCES`],
  toc:  [`MUNDARIJA`, `МУНДАРИЖА`, `СОДЕРЖАНИЕ`, `CONTENTS`],
  thesis:[`DIPLOM ISHI`, `ДИПЛОМ ИШИ`, `ДИПЛОМНАЯ РАБОТА`, `GRADUATION THESIS`],
  topic:[`mavzusidagi`, `мавзусидаги`, `на тему`, `on the topic`],
  done: [`Bajardi`, `Бажарди`, `Выполнил(а)`, `Author`],
  sup:  [`Ilmiy rahbar`, `Илмий раҳбар`, `Научный руководитель`, `Supervisor`],
  fac:  [(f, g) => `${f} fakulteti, ${g} guruh`, (f, g) => `${f} факультети, ${g} гуруҳ`, (f, g) => `Факультет: ${f}, группа ${g}`, (f, g) => `Faculty: ${f}, group ${g}`]
};

/* Taqdimot uchun */
LANG.thanks = [`E'tiboringiz uchun rahmat!`, `Эътиборингиз учун раҳмат!`, `Спасибо за внимание!`, `Thank you for your attention!`];
LANG.speaker = [`Ma'ruzachi`, `Маърузачи`, `Докладчик`, `Speaker`];
LANG.plan = [`Reja`, `Режа`, `План`, `Outline`];
LANG.questions = [`Savollaringiz bo'lsa, marhamat`, `Саволларингиз бўлса, марҳамат`, `Готов ответить на ваши вопросы`, `Questions are welcome`];
