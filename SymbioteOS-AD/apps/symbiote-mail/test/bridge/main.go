// A stand-in for Proton Mail Bridge: Gluon, the mail library Bridge is built on, with a made-up mailbox. For tests only.
package main

import (
	"context"
	"crypto/tls"
	"log"
	"net"
	"os"
	"time"

	"github.com/ProtonMail/gluon"
	"github.com/ProtonMail/gluon/connector"
	"github.com/ProtonMail/gluon/imap"
)

func main() {
	ctx := context.Background()
	cert, err := tls.LoadX509KeyPair(os.Args[1], os.Args[2])
	if err != nil {
		log.Fatal(err)
	}
	server, err := gluon.New(gluon.WithDataDir(os.Args[3]), gluon.WithDatabaseDir(os.Args[3]), gluon.WithDelimiter("/"),
		gluon.WithTLS(&tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12}))
	if err != nil {
		log.Fatal(err)
	}
	flags := imap.NewFlagSet(`\Seen`, `\Flagged`, `\Deleted`)
	box := connector.NewDummy([]string{"remora@example.com"}, []byte("bridge-pass"), 5*time.Millisecond, flags, flags, imap.NewFlagSet())
	if _, err := server.AddUser(ctx, box, []byte("bridge-pass")); err != nil {
		log.Fatal(err)
	}
	if err := box.Sync(ctx); err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:"+os.Args[4])
	if err != nil {
		log.Fatal(err)
	}
	if err := server.Serve(ctx, listener); err != nil {
		log.Fatal(err)
	}
	for err := range server.GetErrorCh() {
		log.Print(err)
	}
}
