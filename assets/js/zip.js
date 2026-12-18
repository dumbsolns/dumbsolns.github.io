/* zip.js: one zip file made in the browser, for "Download all notes" and "Download x.y notes" on
   the home page. assets/js/library.js uses it on computers; phones and tablets get the PDFs one
   after another instead.

   SiteZip.build(files, onProgress, signal) gets the files one after another and gives back (as a
   Promise) a Blob: a zip in which each file is stored as it is. PDFs hardly shrink when packed,
   and storing them needs no library.
     files       [{ url: "notes/4_1/IM.pdf", name: "Industrial Management (IPE 4111).pdf" }, ...]
                 (a name may hold folders: "Semester 4.1/Industrial Management (IPE 4111).pdf")
     onProgress  optional, called as each file starts and as its bytes arrive: onProgress(bytes so
                 far, all files together; the index of the file on its way)
     signal      optional AbortSignal, to stop: the Promise then fails with an AbortError
   SiteZip.works() says whether this browser can make one at all.

   Names are stored as UTF-8. A zip over 4 GB, or with more than 65535 files, needs the Zip64
   format, which this does not write, so build() refuses one (all the notes together are about
   0.2 GB). */
(function () {
  "use strict";

  var LIMIT = 0xffffffff; /* the largest size and offset a plain zip can hold */
  var table = null;

  function works() {
    return typeof fetch === "function" && typeof Blob === "function" && typeof TextEncoder === "function" &&
      typeof DataView === "function" && typeof Promise === "function";
  }

  /* CRC-32, the check sum every zip entry carries */
  function crcTable() {
    table = new Int32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }

  /* the running sum is kept inverted: start with -1, end with (crc ^ -1) >>> 0 */
  function crcAdd(crc, bytes) {
    if (!table) crcTable();
    for (var i = 0, n = bytes.length; i < n; i++) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return crc;
  }

  /* the date and time in the old MS-DOS form that zip files use (local time, 2-second steps) */
  function dosTime(d) {
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    };
  }

  function header(size) {
    return new DataView(new ArrayBuffer(size));
  }

  /* before each file: what it is, its check sum and its size */
  function localHeader(name, crc, size, t) {
    var h = header(30);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true); /* version 2.0 of the format is enough */
    h.setUint16(6, 0x0800, true); /* the name is UTF-8 */
    h.setUint16(8, 0, true); /* stored, not packed */
    h.setUint16(10, t.time, true);
    h.setUint16(12, t.date, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, size, true);
    h.setUint32(22, size, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    return h.buffer;
  }

  /* the list at the end of the zip: the same, plus where each file starts */
  function centralHeader(name, crc, size, t, offset) {
    var h = header(46);
    h.setUint32(0, 0x02014b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 20, true);
    h.setUint16(8, 0x0800, true);
    h.setUint16(10, 0, true);
    h.setUint16(12, t.time, true);
    h.setUint16(14, t.date, true);
    h.setUint32(16, crc, true);
    h.setUint32(20, size, true);
    h.setUint32(24, size, true);
    h.setUint16(28, name.length, true);
    /* 30 extra field, 32 comment, 34 disk, 36 and 38 attributes: all 0 */
    h.setUint32(42, offset, true);
    return h.buffer;
  }

  function endRecord(count, listSize, listOffset) {
    var h = header(22);
    h.setUint32(0, 0x06054b50, true);
    h.setUint16(8, count, true);
    h.setUint16(10, count, true);
    h.setUint32(12, listSize, true);
    h.setUint32(16, listOffset, true);
    return h.buffer;
  }

  /* one file, read as it arrives: its bytes (as a Blob), check sum and size */
  function get(url, signal, onBytes) {
    return fetch(url, signal ? { signal: signal } : {}).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);
      var crc = -1, size = 0, parts = [];
      function take(bytes) {
        crc = crcAdd(crc, bytes);
        size += bytes.length;
        parts.push(bytes);
        onBytes(size);
      }
      function done() {
        return { blob: new Blob(parts), crc: (crc ^ -1) >>> 0, size: size };
      }
      if (!res.body || typeof res.body.getReader !== "function") {
        return res.arrayBuffer().then(function (buf) {
          take(new Uint8Array(buf));
          return done();
        });
      }
      var reader = res.body.getReader();
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return done();
          take(r.value);
          return pump();
        });
      }
      return pump();
    });
  }

  function build(files, onProgress, signal) {
    var t = dosTime(new Date());
    var enc = new TextEncoder();
    var out = [], list = [], offset = 0, before = 0, i = 0;

    function next() {
      if (i === files.length) return finish();
      var f = files[i], name = enc.encode(f.name);
      if (onProgress) onProgress(before, i);
      return get(f.url, signal, function (n) {
        if (onProgress) onProgress(before + n, i);
      }).then(function (got) {
        if (offset + 30 + name.length + got.size > LIMIT) throw new Error("too big for a zip file");
        out.push(localHeader(name, got.crc, got.size, t), name, got.blob);
        list.push(centralHeader(name, got.crc, got.size, t, offset), name);
        offset += 30 + name.length + got.size;
        before += got.size;
        i += 1;
        return next();
      });
    }

    function finish() {
      var listSize = 0;
      list.forEach(function (part) { listSize += part.byteLength; });
      if (offset + listSize > LIMIT) throw new Error("too big for a zip file");
      return new Blob(out.concat(list, [endRecord(files.length, listSize, offset)]), { type: "application/zip" });
    }

    return Promise.resolve().then(function () {
      if (!works()) throw new Error("this browser cannot make a zip file");
      if (files.length > 65535) throw new Error("too many files for a zip file");
      return next();
    });
  }

  window.SiteZip = { build: build, works: works };
})();
