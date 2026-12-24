/*****************************************************************************\
 *                              ContentPacks
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  The extra content (photos, 3D models): which archives there are, which of them something is missing of, and which
 *  files of earlier editions nothing needs any more.
 *
 *  Everything comes from Engine/content-list.txt, which Tools/make_content_list.py writes; the installer reads the same
 *  list (installer-content.iss) and goes by the same rules.  Used by the setup tool.
 *
 *  @author René Weller
 */
#ifndef CONTENT_PACKS_H
#define CONTENT_PACKS_H

#include <QtCore/QList>
#include <QtCore/QString>
#include <QtCore/QStringList>

/** One archive of extra content on GitHub, and what is in it. **/
struct ContentArchive
{
    /** A file of the archive. **/
    struct File
    {
        QString path;       ///< From the archive's folder on.
        qint64  length = 0; ///< In bytes; 0: the file only has to be there.
    };

    QString     group;     ///< images, ships, stations or objects: what is ticked together.
    QString     tag;       ///< The release it hangs off.
    QString     folder;    ///< Where it is unpacked, from the program's folder on.
    QString     name;      ///< The archive's file name.
    QString     sha256;    ///< Its hash, in small hex digits.
    qint64      bytes = 0; ///< Its size.
    QList<File> files;     ///< What is in it.
};

/** The whole list. **/
struct ContentList
{
    /** A file that an earlier edition brought and that nothing needs any more. **/
    struct Old
    {
        QString group;      ///< The group it belonged to.
        QString path;       ///< From the program's folder on.
        qint64  length = 0; ///< Its length: a file of the same name and another length is not ours.
    };

    QList<ContentArchive> archives; ///< The archives, in the order of the list.
    QList<Old>            old;      ///< The files of earlier editions.
};

/**  Reads the list.
 *
 * @param file  Engine/content-list.txt. (in)
 *
 * @return
 *   The list; empty if there is no such file.
 **/
ContentList readContentList( const QString &file );

/**  How many files of an archive are not there, or are not as long as they have to be.
 *
 * @param archive  The archive. (in)
 * @param root     The program's folder. (in)
 *
 * @return
 *   Their number; 0 means that it does not have to be fetched.
 **/
int missingFiles( const ContentArchive &archive, const QString &root );

/**  The files of earlier editions that can go: there, as long as we delivered them, and named by no preset.
 *
 * @param list   The list. (in)
 * @param group  The group. (in)
 * @param root   The program's folder. (in)
 * @param bytes  Optional; receives what they weigh. (out)
 *
 * @return
 *   Their paths from the program's folder on; none as long as something of the group is still missing.
 *
 * A preset of the user's own may well name a model of an earlier edition; it stays then.
 **/
QStringList oldFiles( const ContentList &list, const QString &group, const QString &root, qint64 *bytes = nullptr );

#endif
