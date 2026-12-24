/*****************************************************************************\
 *                              main
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Entry point for the Kaleidoscope Setup tool (see SetupWindow.h).
 *
 *  @author René Weller
 */

#include <QtCore/QTimer>
#include <QtGui/QPixmap>
#include <QtWidgets/QApplication>
#include "SetupWindow.h"

/**  Creates the QApplication, shows the single SetupWindow and runs the event loop.
 *
 * @param argc  Command-line argument count, passed through to QApplication; `--script-shot <png> [height]` saves the
 *              window as it first appears and quits (a test without clicks: which language it speaks; with a height the
 *              whole form fits); `--content` fetches the
 *              extra content that is missing, removes what is no longer needed and quits, without a window. (in)
 * @param argv  Command-line arguments, passed through to QApplication. (in)
 *
 * @return
 *   The event loop's exit code; after `--content` 0 if everything is there, else 1.
 **/
int main( int argc, char *argv[] )
{
    QApplication      app( argc, argv );
    SetupWindow       win;
    const QStringList args = app.arguments();
    if ( args.contains( "--content" ) )
        return win.fetchContent() ? 0 : 1;
    const int shot = static_cast<int>( args.indexOf( "--script-shot" ) );
    if ( shot > 0 && shot + 1 < args.size() )
    {
        win.setAttribute( Qt::WA_ShowWithoutActivating ); // a test run takes nobody's keyboard
        const QString png = args[shot + 1];
        if ( shot + 2 < args.size() )
            win.resize( win.width(), args[shot + 2].toInt() );
        QTimer::singleShot( 800, &win, [&win, png]()
        {
            win.grab().save( png );
            QApplication::quit();
        } );
    }
    win.show();
    return app.exec();
}
