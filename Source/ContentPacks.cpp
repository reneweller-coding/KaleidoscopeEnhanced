/*****************************************************************************\
 *                              ContentPacks
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of the list of extra content -- see ContentPacks.h.
 *
 *  @author René Weller
 */

#include "ContentPacks.h"

#include <QtCore/QByteArray>
#include <QtCore/QDir>
#include <QtCore/QFile>
#include <QtCore/QFileInfo>

ContentList readContentList( const QString &file )
{
    ContentList list;
    QFile       in( file );
    if ( !in.open( QIODevice::ReadOnly ) )
        return list;
    while ( !in.atEnd() )
    {
        const QString line = QString::fromUtf8( in.readLine() ).trimmed();
        if ( line.isEmpty() || line.startsWith( '#' ) )
            continue;
        if ( line.startsWith( '=' ) )
        {
            const QStringList f = line.mid( 1 ).split( '|' );
            if ( f.size() != 6 )
                return ContentList(); // a list of another make: better none than half of it
            ContentArchive a;
            a.bytes = f[0].toLongLong();
            a.sha256 = f[1];
            a.group = f[2];
            a.tag = f[3];
            a.folder = f[4];
            a.name = f[5];
            list.archives << a;
        }
        else if ( line.startsWith( '-' ) )
        {
            const QStringList f = line.mid( 1 ).split( '|' );
            if ( f.size() == 3 )
                list.old << ContentList::Old{ f[1], f[2], f[0].toLongLong() };
        }
        else if ( !list.archives.isEmpty() )
        {
            const qsizetype bar = line.indexOf( '|' );
            if ( bar > 0 )
                list.archives.last().files
                    << ContentArchive::File{ line.mid( bar + 1 ), line.left( bar ).toLongLong() };
        }
    }
    return list;
}

int missingFiles( const ContentArchive &archive, const QString &root )
{
    const QString folder = root + "/" + archive.folder + "/";
    int           missing = 0;
    for ( const ContentArchive::File &f : archive.files )
    {
        const QFileInfo there( folder + f.path );
        if ( !there.isFile() || ( f.length > 0 && there.size() != f.length ) )
            ++missing;
    }
    return missing;
}

QStringList oldFiles( const ContentList &list, const QString &group, const QString &root, qint64 *bytes )
{
    if ( bytes )
        *bytes = 0;
    QStringList found;
    bool        known = false;
    for ( const ContentArchive &a : list.archives )
        if ( a.group == group )
        {
            known = true;
            if ( missingFiles( a, root ) > 0 )
                return found;
        }
    if ( !known )
        return found;
    for ( const ContentList::Old &o : list.old )
        if ( o.group == group && QFileInfo( root + "/" + o.path ).isFile()
             && QFileInfo( root + "/" + o.path ).size() == o.length )
            found << o.path;
    if ( found.isEmpty() )
        return found;

    QByteArray presets;
    const QDir dir( root + "/Presets" );
    for ( const QString &name : dir.entryList( QStringList() << "*.xml", QDir::Files ) )
    {
        QFile f( dir.filePath( name ) );
        if ( f.open( QIODevice::ReadOnly ) )
            presets += f.readAll().toLower();
    }
    // With what stands before the name: Squid.glb is the end of DeepSquid.glb, too.
    auto named = [&presets]( const QString &path )
    {
        const QByteArray name = QFileInfo( path ).fileName().toUtf8().toLower();
        return presets.contains( "\\" + name ) || presets.contains( "/" + name );
    };
    found.removeIf( named );
    if ( bytes )
        for ( const QString &p : found )
            *bytes += QFileInfo( root + "/" + p ).size();
    return found;
}
