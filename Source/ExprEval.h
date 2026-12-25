//---------------------------------------------------------------------------
//                              ExprEval
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  Tiny expression compiler/evaluator for the preset FORMULA LAYER — the MilkDrop lesson: presets become scripts.
 *  A formula string like "0.5 + 0.3*bassRel*sin(6.28*barPhase)" is compiled ONCE (shunting-yard -> RPN program) and
 *  evaluated every frame against the live audio features; the result is uploaded as a float uniform.
 *
 *  Variables (resolved to indices at compile time): the inputs of Source/AudioInputs.def by the name their row gives --
 *    time progress seed1 seed2 seed3  kick snare hat beat onset  bass mid treb level swell  bassSlow midSlow highSlow
 *    beatPhase barPhase phrasePos  advance phase harmAdvance  arousal valence ... (all of them: the handbook's table)
 *  Functions: sin cos tan abs sqrt exp log floor fract tanh sign
 *             min(a,b) max(a,b) pow(a,b) atan2(a,b)  clamp(x,a,b) mix(a,b,t)
 *  Operators: + - * / ^ (power), unary minus, parentheses.
 *
 *  Parse errors are reported to stderr once; a broken expression yields 0.
 *
 *  @author René Weller
 */

#pragma once

#include <vector>
#include <string>

/** Identifiers usable inside a preset `<expr formula="...">` string, and the lookup table that names them. */
namespace ExprVars
{
/** Index of each variable a formula can read; also the layout of the `vars` array passed to ExprProgram::eval().
 *
 * V_<id> for every number of the table of inputs (AudioInputs.def, which describes them); one whose row names no
 * variable (names() gives "") has a place here and cannot be written in a formula.
 **/
enum IndexE
{
/// @cond AUDIO_INPUT_ROWS
#define AUDIO_INPUT( id, uniform, formula, value, speed, range, meaning ) V_##id,
#define FORMULA_INPUT( id, formula, value, speed, range, meaning )        V_##id,
#include "AudioInputs.def"
    /// @endcond
    V_COUNT
};
/**  The variables' names, indexed by IndexE (V_COUNT of them).
 *
 * @return
 *   Pointer to a static array of C strings; "" for a variable that formulas cannot name.
 **/
const char *const *names();
}

/** @class ExprProgram
 *
 * Compiles a formula-language expression string into an RPN program and evaluates it against live variables.
 *
 * Used for a preset's `<expr name="..." formula="...">` uniform overrides:
 * compile() is called once at preset-load time (see
 * Configuration::addUniforms()) turning the formula text into a flat
 * `std::vector<Op>` RPN program via shunting-yard; eval() then runs that
 * program every frame against a caller-filled `float[ExprVars::V_COUNT]`
 * array with no further allocation or parsing. An instance that failed to
 * compile (valid() == false) evaluates to 0 rather than crashing or using
 * stale state.
 **/
class ExprProgram
{
public:
    /**  Parses and compiles @p formula into the internal RPN program.
     *
     * @param formula   The expression source, e.g. "0.5 + 0.3*bassRel*sin(6.28*barPhase)". (in)
     * @param context   A label identifying the formula's origin (e.g. uniform/shader name), used only to prefix
     *                  stderr error messages. (in)
     * @param outError  Optional: on failure, receives the same message logged to stderr (without the "Expr
     *                  [context]: " prefix) — e.g. for surfacing in a UI tooltip. Left untouched on success or when
     *                  null. (out)
     *
     * @return
     *   True on success; false on a parse error (unknown identifier, unexpected character, unbalanced parens,
     *   misplaced comma, or a malformed/unbalanced RPN stack) — the program then evaluates to 0 via eval().
     **/
    bool compile( const std::string &formula, const std::string &context, std::string *outError = nullptr );

    /**  Runs the compiled RPN program against a filled variable array.
     *
     * @param vars  Array of ExprVars::V_COUNT floats, indexed by ExprVars::Index, holding the current audio/time
     *              feature values. (in)
     *
     * @return
     *   The formula's result, or 0 if compile() had failed (or the stack didn't reduce to exactly one value).
     **/
    float eval( const float *vars ) const;

    /**  True if the last compile() call succeeded.
     *
     * @return
     *   True if the last compile() call succeeded.
     **/
    bool valid() const { return m_ok; }
    /**  Whether the program reads a variable.
     *
     * @param var  The variable (ExprVars::IndexE). (in)
     *
     * @return
     *   True if it does.
     **/
    bool reads( int var ) const;

private:
    /** One RPN instruction: code<0 means push const (OpConst, value=the constant) or push var (OpVar, value=the
     * ExprVars index as a float); code>=0 is an operator/function opcode consuming its operands off the stack.
     **/
    struct Op
    {
        int   code;  /**< OpConst, OpVar, or an operator/function opcode. */
        float value; /**< The constant, or the ExprVars index for OpVar; unused for operators. */
    };
    std::vector<Op> m_prog; ///< The compiled program, in RPN (postfix) order, as produced by compile()'s shunting-yard
                            ///< pass.
    bool m_ok = false;      ///< Whether m_prog is a valid, safely-evaluable program (set by compile()).
public:
    /** Default construction, which the declared copy operations would otherwise suppress. */
    ExprProgram() = default;

    /** Member-wise copy; programs live by value in EffectShader's expression list (CGVR template: always declared). */
    ExprProgram( const ExprProgram & ) = default;
    /**  Member-wise copy assignment.
     *
     * @return
     *   This object, as assigned member by member.
     **/
    ExprProgram &operator=( const ExprProgram & ) = default;
    /** Member-wise move; declared because a declared copy would suppress it. */
    ExprProgram( ExprProgram && ) = default;
    /**  Member-wise move assignment.
     *
     * @return
     *   This object, as assigned member by member.
     **/
    ExprProgram &operator=( ExprProgram && ) = default;
};
