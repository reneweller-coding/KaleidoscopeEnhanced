//---------------------------------------------------------------------------
//                              AnalysisSelfTest
//---------------------------------------------------------------------------
//  Copyright (C): 2026 reneweller, MIT License (see LICENSE)
//---------------------------------------------------------------------------
/*! @file
 *
 *  @brief
 *  The music analysis' part of `Kaleidoscope.exe -q`: its clocks after hours of a show, and its listeners.
 *
 *  Beside CueSelfTest.cpp, which runs it: every check plays made-up music through the analyser and knows what is in it.
 *
 *  @author René Weller
 */

#ifndef ANALYSISSELFTEST_H
#define ANALYSISSELFTEST_H

#include <string>

/** Takes one check's outcome: whether it held, what was checked, and the numbers behind it. */
using CheckFn = void ( * )( bool ok, const char *what, const std::string &detail );

/**  Checks the analyser, the conditioner's clocks and the listeners.
 *
 * @param check  Counts and prints the outcomes. (in)
 **/
void analysisChecks( CheckFn check );

#endif // ANALYSISSELFTEST_H
