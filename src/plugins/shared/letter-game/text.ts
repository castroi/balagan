/** Hebrew wording that depends on a number. */

/** "מילה אחת" / "5 מילים" */
export const wordCountLabel = (n: number): string => (n === 1 ? 'מילה אחת' : `${n} מילים`);

/** "1 הושלמה" / "3 הושלמו" */
export const doneLabel = (n: number): string => `${n} ${n === 1 ? 'הושלמה' : 'הושלמו'}`;

/** "שאלה אחת" / "5 שאלות" */
export const questionCountLabel = (n: number): string => (n === 1 ? 'שאלה אחת' : `${n} שאלות`);

/** "אות אחת", "6 אותיות". */
export const letterCountLabel = (n: number): string => (n === 1 ? 'אות אחת' : `${n} אותיות`);
