import ItemsQuestionModel from 'core/js/models/itemsQuestionModel';

export default class McqModel extends ItemsQuestionModel {

  // MOUNJARO (RT 1304260): a question may accept more than one answer. _correctAnswerSets lists them as item indexes,
  // e.g. [[0, 1, 2, 3], [0, 1, 2], [3]]: the answer is correct when the ticked items are exactly one of the sets.
  // Without _correctAnswerSets the standard marking applies.
  isCorrect() {
    const isCorrect = super.isCorrect();
    const sets = this.get('_correctAnswerSets');
    if (!Array.isArray(sets) || !sets.length) return isCorrect;
    const ticked = this.getChildren().filter(item => item.get('_isActive')).map(item => item.get('_index')).sort((a, b) => a - b);
    const matches = sets.some(set => set.length === ticked.length && [...set].sort((a, b) => a - b).every((v, i) => v === ticked[i]));
    if (matches) {
      this.getChildren().forEach(item => { if (item.get('_isActive')) item.set('_isCorrect', true); });
      this.set({ _numberOfIncorrectAnswers: 0, _numberOfPartlyCorrectAnswers: 0 });
    }
    return matches;
  }

}
