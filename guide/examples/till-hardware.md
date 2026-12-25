# Connect a Till's Hardware

The configuration of one store's tills, from the first request to the last. At the end a counter till has its device, a barcode scanner with a prefix per symbology, a receipt printer, a scale and a payment terminal; a tablet till prints on a Bluetooth printer and holds a device role in its store; the store has a label printer; and one payment terminal and one role have been retired again.

Every object on this page is configuration: it is created, read, changed and deleted through the API, and no request here reaches a machine. What the till's software does with each object is described where the object is: see the links in each step.

**Base URL:** `https://example.app.heads.com/api/v1`
**API Keys:** `banana` and `banana-admin` (passed via Basic Auth with an empty username: `-u ":banana"`)

> **See also:** [POS Examples → Devices](pos.md#devices) | [Printers](pos.md#printers) | [Payment Terminals](pos.md#payment-terminals) | [Examples Index](../examples.md)

---

## Before You Start

**Two keys.** The devices, scanners, printers, scales, tills and payment terminals are under `pos:write`. The device roles are under `admin`, and `admin` alone reaches neither a device nor a store. The requests on this page were sent with two keys (see [API-Key Credentials](../../reference/credentials.md#api-key-credentials) and [Provisioning Users and Access](../provisioning-users.md#step-3--credentials)):

| Key | Scopes | What it does here |
|---|---|---|
| `banana` | `pos:write`, `supply-chains:read`, `retail:read` | Steps 1 to 6, and the payment terminal of step 8. `supply-chains:read` reaches the store that a till, a printer and a payment terminal name. `retail:read` reaches the payment method that a payment terminal names |
| `banana-admin` | `admin`, `pos:read`, `supply-chains:read` | The device role of step 7 and its end in step 9. `pos:read` reaches the device that an assignment names, `supply-chains:read` the store |

Ask each key what it holds before the first request:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/scopes"
# → 200 ["supply-chains:read","pos:write","retail:read"]

curl -X GET -u ":banana-admin" "https://example.app.heads.com/api/v1/scopes"
# → 200 ["supply-chains:read","pos:read","admin"]
```

A scope that is missing does not always refuse the request. A till that names a store the key cannot reach is a `400` (step 1), and a payment terminal that names a payment method the key cannot reach is stored without it (step 5): see [What Can Go Wrong](#what-can-go-wrong).

**What must exist.**

| Object | In this guide | What it needs |
|---|---|---|
| Your company | `com.example.companyId=NORDIC-HOME`, Nordic Home AB | See [Organization examples](organization.md) |
| The store | `com.example.storeId=HARBOUR`, Harbour Store | The company as `owner` |
| A payment method | `methodId=com.example.card`, Card | The method that the payment terminal serves. See [Configuration examples](configuration.md) |

**Identifiers of your own.** Every object below is created with an identifier of yours (`com.example.deviceId`, `com.example.printerId`, …) and is addressed by it in every later request. A POS terminal is the exception: it is identified by its name, `posTerminalName`.

---

## Step 1: The Devices and the Counter Till

A **device** is the machine a till runs on. A **POS terminal** is the till: it belongs to a store through `associatedNode` and names its machine in `assignedDevice`. Create the two devices of the store first:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/devices" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.deviceId": "COUNTER-1"}, "name": "Harbour counter 1", "status": "Active"},
       {"identifiers": {"com.example.deviceId": "TABLET-1"}, "name": "Harbour floor tablet", "status": "Active"}]'
```

`200`:

```json
[{"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"},
 {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "TABLET-1"}, "status": "Active", "name": "Harbour floor tablet"}]
```

A device's default body is `identifiers`, `status` and `name`. Its scanner and its scale, which steps 2 and 4 add, are read by name.

Then the counter till, on the first device. The tablet's till is made in step 3, with its printer:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"posTerminalName": "Harbour 1"},
        "status": "Active",
        "assignedDevice": {"identifiers": {"com.example.deviceId": "COUNTER-1"}},
        "associatedNode": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`:

```json
[{"@type": "POS terminal",
  "identifiers": {"@type": "POS terminal identifiers", "key": "<key>", "posTerminalName": "Harbour 1"},
  "status": "Active",
  "posPrefix": "OPF",
  "assignedDevice": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"},
  "associatedNode": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"}}]
```

`posPrefix` is the register's id. It was left out of the request, so the server issued one at random. It is set once: to choose it, send it in this request ([The Register Id, `posPrefix`](pos.md#the-register-id-posprefix)).

A key without `supply-chains:read` does not reach the store, and the same request answers `400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "Could not establish an identity of type agent from the data included in the \"associatedNode\" member of the input object"}
```

---

## Step 2: The Scanner and Its Prefixes

A barcode scanner is an object of its own, and a device names it in `barcodeScanner`. The scanner's kind is its `@type`, and `/v1/barcode-scanners` creates none without it. The same request without `@type` answers `400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "A barcode scanner needs a concrete @type: '…', '…'."}
```

The message lists five kinds and leaves out `USB HID POS barcode scanner`, which is created like the others. The six kinds, with the members and the defaults of each, are the rows of the table in [Scanners and the Read-Only Device Collections](pos.md#scanners-and-the-read-only-device-collections). The counter's scanner is a `USB HID POS barcode scanner`, created with its USB ids and with one prefix that it puts in front of every code:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "USB HID POS barcode scanner",
        "identifiers": {"com.example.scannerId": "SCAN-1"},
        "name": "Counter scanner",
        "usbVendorId": "0c2e", "usbProductId": "1007",
        "prefixToRemove": "A"}]'
```

`200`:

```json
[{"@type": "USB HID POS barcode scanner",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scannerId": "SCAN-1"},
  "name": "Counter scanner", "hideScanTargetChip": false,
  "prefixToRemove": "A", "prefixes": [],
  "usbVendorId": "0c2e", "usbProductId": "1007"}]
```

`prefixToRemove` is one exact prefix for every code. A scanner that reports the symbology of each code can have one prefix per symbology instead, in `prefixes`:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners/com.example.scannerId=SCAN-1~just(prefixes,prefixToRemove)" \
  -H "Content-Type: application/json" \
  -d '{"prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}]}'
```

`200`:

```json
{"@type": "USB HID POS barcode scanner",
 "prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}],
 "prefixToRemove": "A"}
```

The answer still holds `"prefixToRemove": "A"`, and it is out of use: a non-empty `prefixes` takes precedence over `prefixToRemove`, for the symbologies it does not list as well. `prefixToRemove` applies again when `prefixes` is `[]`.

**A `PATCH` of `prefixes` replaces the list.** To add a prefix for Code 128, a request that holds only the new entry leaves that entry alone:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners/com.example.scannerId=SCAN-1~just(prefixes,prefixToRemove)" \
  -H "Content-Type: application/json" \
  -d '{"prefixes": [{"symbology": "code_128", "prefix": "]C1"}]}'
```

`200`:

```json
{"@type": "USB HID POS barcode scanner",
 "prefixes": [{"symbology": "code_128", "prefix": "]C1"}],
 "prefixToRemove": "A"}
```

Send the whole list:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/barcode-scanners/com.example.scannerId=SCAN-1~just(prefixes,prefixToRemove)" \
  -H "Content-Type: application/json" \
  -d '{"prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}, {"symbology": "code_128", "prefix": "]C1"}]}'
```

`200`:

```json
{"@type": "USB HID POS barcode scanner",
 "prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}, {"symbology": "code_128", "prefix": "]C1"}],
 "prefixToRemove": "A"}
```

A symbology may appear once. A list with two entries for `qr_code` answers `400` with `details` `Duplicate prefixes.symbology 'qr_code'`, and the stored list stays. The symbologies and the other two refusals are in [A Prefix to Remove From Every Scan](pos.md#a-prefix-to-remove-from-every-scan).

Then name the scanner on the device:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=COUNTER-1~just(barcodeScanner)" \
  -H "Content-Type: application/json" \
  -d '{"barcodeScanner": {"identifiers": {"com.example.scannerId": "SCAN-1"}}}'
```

`200`:

```json
{"@type": "device",
 "barcodeScanner": {"@type": "USB HID POS barcode scanner",
   "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scannerId": "SCAN-1"},
   "name": "Counter scanner", "hideScanTargetChip": false,
   "prefixToRemove": "A",
   "prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}, {"symbology": "code_128", "prefix": "]C1"}],
   "usbVendorId": "0c2e", "usbProductId": "1007"}}
```

---

## Step 3: The Printers

A printer's kind is its `@type` too, and each kind has a collection of its own. `/v1/printers` lists them all. A printer can name the store it stands in with `associatedNode`.

### 3a. The counter's receipt printer

A network receipt printer, here an Epson ePOS printer, and then the till that prints its receipts on it:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epson-epos-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "RECEIPT-1"},
        "name": "Counter receipt printer",
        "url": "http://192.168.20.51:8008", "deviceID": "local_printer",
        "associatedNode": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`:

```json
[{"@type": "epson ePOS printer",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.printerId": "RECEIPT-1"},
  "name": "Counter receipt printer",
  "associatedNode": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "url": "http://192.168.20.51:8008", "deviceID": "local_printer"}]
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals/posTerminalName=Harbour%201~just(receiptPrinter)" \
  -H "Content-Type: application/json" \
  -d '{"receiptPrinter": {"identifiers": {"com.example.printerId": "RECEIPT-1"}}}'
```

`200`:

```json
{"@type": "POS terminal",
 "receiptPrinter": {"@type": "epson ePOS printer",
   "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.printerId": "RECEIPT-1"},
   "name": "Counter receipt printer",
   "associatedNode": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
   "url": "http://192.168.20.51:8008", "deviceID": "local_printer"}}
```

A plain `GET` of the till does not hold `receiptPrinter`: name it to read it. The other receipt printer kinds, and a till's `documentPrinter` for plain paper, are in [Printers](pos.md#printers) and [POS Terminals](pos.md#pos-terminals). A device that drives a serial printer of its own names it in the device's `serialPrinter`. A serial printer gets no default for `baudRate`, `dataBits` or `stopBits`: send them.

### 3b. The label printer

An Epson label USB printer, for price tags and barcode labels. Its `device`, the USB `VID:PID` pair, is optional, so the printer can be registered before anyone has read the pair off the machine:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/epson-label-usb-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "LABEL-1"},
        "name": "Shelf label printer",
        "associatedNode": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`:

```json
[{"@type": "Epson label USB printer",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.printerId": "LABEL-1"},
  "name": "Shelf label printer",
  "associatedNode": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"}}]
```

The pair is checked when it comes. An operating system's name for the port is not a pair, and `{"device": "usb0"}` answers `400`:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "device must be a hexadecimal VID:PID pair as printed by lsusb, e.g. '04b8:0e2d'"}
```

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/epson-label-usb-printers/com.example.printerId=LABEL-1~just(device)" \
  -H "Content-Type: application/json" \
  -d '{"device": "04b8:0202"}'
# → 200 {"@type": "Epson label USB printer", "device": "04b8:0202"}
```

No request of this guide names the label printer on a till or a device: it is registered in its collection, with its store. The serial kind and `transport` are in [Label Printers and Bluetooth Printers](pos.md#label-printers-and-bluetooth-printers).

### 3c. The tablet's Bluetooth printer, and the tablet's till

A Star Bluetooth printer is a receipt printer paired with the iOS app. `deviceID` is the printer's identifier, such as its Bluetooth address:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/star-bluetooth-printers" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.printerId": "BT-1"},
        "name": "Tablet receipt printer",
        "deviceID": "00:11:62:00:00:00",
        "associatedNode": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`:

```json
[{"@type": "star Bluetooth printer",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.printerId": "BT-1"},
  "name": "Tablet receipt printer",
  "associatedNode": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "deviceID": "00:11:62:00:00:00"}]
```

The tablet's till takes its device and its receipt printer in the request that creates it:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"posTerminalName": "Harbour floor"},
        "status": "Active",
        "assignedDevice": {"identifiers": {"com.example.deviceId": "TABLET-1"}},
        "receiptPrinter": {"identifiers": {"com.example.printerId": "BT-1"}},
        "associatedNode": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`, the till with `posPrefix` `EGC`, its `assignedDevice`, its `associatedNode` and its `receiptPrinter`:

```json
[{"@type": "POS terminal",
  "identifiers": {"@type": "POS terminal identifiers", "key": "<key>", "posTerminalName": "Harbour floor"},
  "status": "Active", "posPrefix": "EGC",
  "assignedDevice": {"@type": "device", "identifiers": {"…": "…", "com.example.deviceId": "TABLET-1"}, "status": "Active", "name": "Harbour floor tablet"},
  "associatedNode": {"@type": "store", "identifiers": {"…": "…", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "receiptPrinter": {"@type": "star Bluetooth printer", "identifiers": {"…": "…", "com.example.printerId": "BT-1"}, "name": "Tablet receipt printer", "associatedNode": {"…": "…"}, "deviceID": "00:11:62:00:00:00"}}]
```

### The store's printers

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/printers~where(associatedNode/identifiers/com.example.storeId=HARBOUR)~just(name)"
```

`200`:

```json
[{"@type": "epson ePOS printer", "name": "Counter receipt printer"},
 {"@type": "Epson label USB printer", "name": "Shelf label printer"},
 {"@type": "star Bluetooth printer", "name": "Tablet receipt printer"}]
```

---

## Step 4: The Scale

A scale is a `serial scale` or, for testing without hardware, a `dummy scale`. As for a scanner, a `POST /v1/scales` without `@type` answers `400`, with `details` `A scale needs a concrete @type: 'serial scale', 'dummy scale'.` The counter's scale, with nothing but its port:

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/scales" \
  -H "Content-Type: application/json" \
  -d '[{"@type": "serial scale", "identifiers": {"com.example.scaleId": "SCALE-1"}, "name": "Counter scale", "port": "COM5"}]'
```

`200`:

```json
[{"@type": "serial scale",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scaleId": "SCALE-1"},
  "name": "Counter scale", "port": "COM5", "baudRate": 9600, "dataBits": 8, "stopBits": 1, "parity": "None"}]
```

The four serial members were left out and read their defaults. Compare them with the scale's own settings and send the ones that differ. Then name the scale on the device:

```bash
curl -X PATCH -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=COUNTER-1~just(scale)" \
  -H "Content-Type: application/json" \
  -d '{"scale": {"identifiers": {"com.example.scaleId": "SCALE-1"}}}'
```

`200`:

```json
{"@type": "device",
 "scale": {"@type": "serial scale",
   "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scaleId": "SCALE-1"},
   "name": "Counter scale", "port": "COM5", "baudRate": 9600, "dataBits": 8, "stopBits": 1, "parity": "None"}}
```

The refusals of a scale are in [Scales](pos.md#scales).

---

## Step 5: The Payment Terminal

A payment terminal names the payment method it serves (`method`), the address at which it is reached directly (`directUrl`), the store it is assigned to (`store`) and the device it is preferred for (`connectedDevice`). With `connectedDevice` set, the terminal is selected for that device without a picker.

`directUrl` must be an absolute URL. An address without a scheme, `"192.168.20.93:9600"`, answers `400` and creates nothing:

```json
{"@type": "bad request",
 "error": "The request was invalid and could not be processed.",
 "details": "Direct URL must be an absolute URL, for example tcp://192.168.20.93:9600."}
```

```bash
curl -X POST -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.terminalId": "CARD-1"},
        "name": "Counter card terminal",
        "method": {"identifiers": {"methodId": "com.example.card"}},
        "directUrl": "tcp://192.168.20.93:9600",
        "connectedDevice": {"identifiers": {"com.example.deviceId": "COUNTER-1"}},
        "store": {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`:

```json
[{"@type": "payment terminal",
  "identifiers": {"@type": "payment terminal identifiers", "key": "<key>"},
  "name": "Counter card terminal",
  "methods": [{"@type": "payment method", "identifiers": {"@type": "payment method identifiers", "key": "<key>", "methodId": "com.example.card"}, "name": "Card"}],
  "method": {"@type": "payment method", "identifiers": {"@type": "payment method identifiers", "key": "<key>", "methodId": "com.example.card"}, "name": "Card"},
  "directUrl": "tcp://192.168.20.93:9600",
  "connectedDevice": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"},
  "store": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"}}]
```

The answer that creates a payment terminal holds its `key` and not the identifier you sent. The identifier is stored: a `GET` of the terminal, and the answer of a later write, hold it.

**Look at `methods` in the answer.** Under a key without `retail:read` the same request answers `200` and the terminal reads `"method": null` and `"methods": []`: the key does not reach the payment method, and the terminal is stored without it. With `retail:read`, a `methodId` that no payment method has answers `400` `Found no matching 'payment method' using this index. Check identifiers.`

A plain `GET` of a payment terminal is `identifiers`, `name` and `methods`. Name `directUrl`, `connectedDevice` and `store` to read them.

`store` is also what places the terminal under a payment integration: a terminal without a `store` is not among the terminals an integration serves. See [The Terminals an Integration Serves](payment-epi.md#the-terminals-an-integration-serves). A terminal on a serial port is a `serial payment terminal`: see [Payment Terminals](pos.md#payment-terminals).

---

## Step 6: Check the Result

The counter's device with its scanner and its scale:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/devices/com.example.deviceId=COUNTER-1~just(name,barcodeScanner,scale)"
```

`200`:

```json
{"@type": "device",
 "name": "Harbour counter 1",
 "barcodeScanner": {"@type": "USB HID POS barcode scanner",
   "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scannerId": "SCAN-1"},
   "name": "Counter scanner", "hideScanTargetChip": false,
   "prefixToRemove": "A",
   "prefixes": [{"symbology": "ean_13", "prefix": "F"}, {"symbology": "qr_code", "prefix": "]Q1"}, {"symbology": "code_128", "prefix": "]C1"}],
   "usbVendorId": "0c2e", "usbProductId": "1007"},
 "scale": {"@type": "serial scale",
   "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.scaleId": "SCALE-1"},
   "name": "Counter scale", "port": "COM5", "baudRate": 9600, "dataBits": 8, "stopBits": 1, "parity": "None"}}
```

The store's tills, each with its device and its receipt printer:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/pos-terminals~where(associatedNode/identifiers/com.example.storeId=HARBOUR)~just(identifiers,assignedDevice,receiptPrinter)"
```

`200`, trimmed to the names:

```json
[{"@type": "POS terminal",
  "identifiers": {"@type": "POS terminal identifiers", "key": "<key>", "posTerminalName": "Harbour 1"},
  "assignedDevice": {"@type": "device", "identifiers": {"…": "…", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"},
  "receiptPrinter": {"@type": "epson ePOS printer", "identifiers": {"…": "…", "com.example.printerId": "RECEIPT-1"}, "name": "Counter receipt printer", "…": "…"}},
 {"@type": "POS terminal",
  "identifiers": {"@type": "POS terminal identifiers", "key": "<key>", "posTerminalName": "Harbour floor"},
  "assignedDevice": {"@type": "device", "identifiers": {"…": "…", "com.example.deviceId": "TABLET-1"}, "status": "Active", "name": "Harbour floor tablet"},
  "receiptPrinter": {"@type": "star Bluetooth printer", "identifiers": {"…": "…", "com.example.printerId": "BT-1"}, "name": "Tablet receipt printer", "…": "…"}}]
```

And the store's payment terminals:

```bash
curl -X GET -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals~where(store/identifiers/com.example.storeId=HARBOUR)~just(name,connectedDevice)"
```

`200`:

```json
[{"@type": "payment terminal",
  "name": "Counter card terminal",
  "connectedDevice": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"}}]
```

---

## Step 7: A Device Role

A **device role** is a named collection of device permissions, and a **device role assignment** gives one device the role at one organizational node. The three collections need `admin`: under `banana`, `GET /v1/device-roles` answers `404`. This step is sent with `banana-admin`.

A permission, and a role that holds it:

```bash
curl -X POST -u ":banana-admin" "https://example.app.heads.com/api/v1/device-permissions" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"permissionName": "com.example.kiosk"}}]'
```

`200`:

```json
[{"@type": "device permission", "identifiers": {"@type": "authz permission identifiers", "key": "<key>", "permissionName": "com.example.kiosk"}}]
```

```bash
curl -X POST -u ":banana-admin" "https://example.app.heads.com/api/v1/device-roles" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"deviceRoleID": "example.kiosk"}, "name": "Kiosk",
        "permissions": [{"identifiers": {"permissionName": "com.example.kiosk"}}]}]'
```

`200`:

```json
[{"@type": "device role",
  "identifiers": {"@type": "device role identifiers", "key": "<key>", "deviceRoleID": "example.kiosk"},
  "name": "Kiosk",
  "permissions": [{"@type": "device permission", "identifiers": {"@type": "authz permission identifiers", "key": "<key>", "permissionName": "com.example.kiosk"}}]}]
```

Then the role on the tablet in the Harbour store and, for the opening week, on the counter's device too. Give each assignment an identifier of your own, so that it can be removed later:

```bash
curl -X POST -u ":banana-admin" "https://example.app.heads.com/api/v1/device-role-assignments" \
  -H "Content-Type: application/json" \
  -d '[{"identifiers": {"com.example.assignmentId": "TABLET-1-kiosk"},
        "device": {"identifiers": {"com.example.deviceId": "TABLET-1"}},
        "role":   {"identifiers": {"deviceRoleID": "example.kiosk"}},
        "node":   {"identifiers": {"com.example.storeId": "HARBOUR"}}},
       {"identifiers": {"com.example.assignmentId": "COUNTER-1-kiosk"},
        "device": {"identifiers": {"com.example.deviceId": "COUNTER-1"}},
        "role":   {"identifiers": {"deviceRoleID": "example.kiosk"}},
        "node":   {"identifiers": {"com.example.storeId": "HARBOUR"}}}]'
```

`200`, each assignment with its `device`, `node` and `role`:

```json
[{"@type": "device role assignment",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.assignmentId": "TABLET-1-kiosk"},
  "device": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "TABLET-1"}, "status": "Active", "name": "Harbour floor tablet"},
  "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "role": {"@type": "device role", "identifiers": {"@type": "device role identifiers", "key": "<key>", "deviceRoleID": "example.kiosk"}, "name": "Kiosk"}},
 {"@type": "device role assignment",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.assignmentId": "COUNTER-1-kiosk"},
  "device": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"},
  "node": {"@type": "store", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.storeId": "HARBOUR"}, "name": "Harbour Store"},
  "role": {"@type": "device role", "identifiers": {"@type": "device role identifiers", "key": "<key>", "deviceRoleID": "example.kiosk"}, "name": "Kiosk"}}]
```

**Look for `device` and `node` in the answer.** A key that holds `admin` and neither `pos:read` nor `supply-chains:read` reaches no device and no store: the same request answers `200` and the assignment is stored with its `role` alone. With the two scopes, a device identifier that no device has answers `400` `Found no matching 'device' using this index. Check identifiers.`

The role's assignments, read by the role:

```bash
curl -X GET -u ":banana-admin" "https://example.app.heads.com/api/v1/device-role-assignments~where(role/identifiers/deviceRoleID=example.kiosk)~just(identifiers,device)"
```

`200`:

```json
[{"@type": "device role assignment",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.assignmentId": "TABLET-1-kiosk"},
  "device": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "TABLET-1"}, "status": "Active", "name": "Harbour floor tablet"}},
 {"@type": "device role assignment",
  "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.assignmentId": "COUNTER-1-kiosk"},
  "device": {"@type": "device", "identifiers": {"@type": "common identifiers", "key": "<key>", "com.example.deviceId": "COUNTER-1"}, "status": "Active", "name": "Harbour counter 1"}}]
```

The model behind the three collections is in [Device Roles](pos.md#device-roles).

---

## Step 8: Retire a Payment Terminal

The card terminal at the counter is taken out of the store. `DELETE` removes a payment terminal, and it takes `pos:write`. Sent with `banana-admin`, which holds `pos:read`, the request answers `200` and removes nothing:

```bash
curl -X DELETE -u ":banana-admin" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=CARD-1"
```

```json
{"deletedCount": 0, "info": "Nothing happened"}
```

Sent with `banana`:

```bash
curl -X DELETE -u ":banana" "https://example.app.heads.com/api/v1/payment-terminals/com.example.terminalId=CARD-1"
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

Read `deletedCount`, not the status. Afterwards `GET /v1/payment-terminals/com.example.terminalId=CARD-1` answers `200` `null`. A terminal is kept while a till has a payment in progress on it, and the `DELETE` answers `409`: see [Payment Terminals](pos.md#payment-terminals). The terminal of this guide, which names the counter's device in `connectedDevice`, is removed when no payment is running on it.

---

## Step 9: Retire One Assignment, Then the Role

The opening week is over, and the counter's device gives the role back. `DELETE` of an assignment revokes the role for that device at that node:

```bash
curl -X DELETE -u ":banana-admin" "https://example.app.heads.com/api/v1/device-role-assignments/com.example.assignmentId=COUNTER-1-kiosk"
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

Later the role itself is retired. `DELETE` of a role removes the role and every assignment of it, so the tablet's assignment needs no request of its own:

```bash
curl -X DELETE -u ":banana-admin" "https://example.app.heads.com/api/v1/device-roles/deviceRoleID=example.kiosk"
```

`200`:

```json
{"deletedCount": 1, "info": "Deleted 1 items"}
```

Afterwards `GET /v1/device-roles/deviceRoleID=example.kiosk` and `GET /v1/device-role-assignments/com.example.assignmentId=TABLET-1-kiosk` both answer `200` `null`, and the list of step 7 reads `[]`.

---

## What This Leaves on the Tenant

| What | How to remove it |
|---|---|
| The payment terminal `CARD-1` (step 5) | Removed in step 8 |
| The device role `example.kiosk` and its two assignments (step 7) | Removed in step 9 |
| The device permission `com.example.kiosk` (step 7) | Cannot be removed through the API. `DELETE /v1/device-permissions/permissionName=com.example.kiosk`, with `banana-admin`, answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the permission is unchanged, also after its role is removed |
| The tills `Harbour 1` and `Harbour floor` (steps 1 and 3), each with its `posPrefix` | Cannot be removed through the API. `DELETE /v1/pos-terminals/posTerminalName=Harbour%201`, with `banana`, answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the till is unchanged. Retire each one: `PATCH /v1/pos-terminals/posTerminalName=Harbour%201` with `{"status": "Inactive"}`, and the till reads `"status": "Inactive"` |
| The scale `SCALE-1` (step 4) | `DELETE /v1/scales/com.example.scaleId=SCALE-1`, with `banana`, answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. Afterwards the scale reads `200` `null` and the device `COUNTER-1` reads `"scale": null`. See [Scales](pos.md#scales) |
| The scanner `SCAN-1` (step 2) | `DELETE /v1/barcode-scanners/com.example.scannerId=SCAN-1`, with `banana`, answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. Afterwards the scanner reads `200` `null` and the device `COUNTER-1` reads `"barcodeScanner": null` |
| The label printer `LABEL-1` and the Bluetooth printer `BT-1` (step 3) | `DELETE /v1/epson-label-usb-printers/com.example.printerId=LABEL-1` and `DELETE /v1/star-bluetooth-printers/com.example.printerId=BT-1`, with `banana`, each answer `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. Afterwards each printer reads `200` `null`, and a till that named the Bluetooth printer reads `"receiptPrinter": null`. See [Label Printers and Bluetooth Printers](pos.md#label-printers-and-bluetooth-printers) |
| The receipt printer `RECEIPT-1` (step 3) | `DELETE /v1/epson-epos-printers/com.example.printerId=RECEIPT-1`, with `banana`, answers `200` `{"deletedCount": 1, "info": "Deleted 1 items"}`. Afterwards the printer reads `200` `null` and the till `Harbour 1` reads `"receiptPrinter": null` |
| The devices `COUNTER-1` and `TABLET-1` (step 1), the first with the scanner and the scale that steps 2 and 4 named on it | Cannot be removed through the API. `DELETE /v1/devices/com.example.deviceId=COUNTER-1`, with `banana`, answers `200` `{"deletedCount": 0, "info": "Nothing happened"}` and the device is unchanged, whether a till names it or not. Retire each one: `PATCH /v1/devices/com.example.deviceId=COUNTER-1` with `{"status": "Inactive"}`, and the device reads `"status": "Inactive"` |

A `DELETE` answers `200` for nearly every address, whatever it did: see [gotcha 105](../../reference/common-gotchas.md#105-what-a-delete-does-differs-by-resource-and-deletedcount-does-not-say-which).

---

## What Can Go Wrong

| Step | Status | Message | Cause |
|---|---|---|---|
| 1, 3 | `400` | `Could not establish an identity of type agent from the data included in the "associatedNode" member of the input object` | The key does not reach the store: it lacks `supply-chains:read` |
| 2 | `400` | `A barcode scanner needs a concrete @type: ` and five of the six kinds | A scanner without `@type`, or with the abstract `barcode scanner` |
| 2 | `400` | `Duplicate prefixes.symbology 'qr_code'` | The same symbology twice in `prefixes` |
| 3 | `400` | `device must be a hexadecimal VID:PID pair as printed by lsusb, e.g. '04b8:0e2d'` | A label printer's `device` that is not a `VID:PID` pair |
| 4 | `400` | `A scale needs a concrete @type: 'serial scale', 'dummy scale'.` | A scale without `@type`. A device's `scale` that names no existing scale answers the same |
| 5 | `400` | `Direct URL must be an absolute URL, for example tcp://192.168.20.93:9600.` | A `directUrl` without a scheme. `""` clears the member |
| 5 | `400` | `Found no matching 'payment method' using this index. Check identifiers.` | A `methodId` that no payment method has, under a key with `retail:read` |
| 7 | `404` | `The requested resource was not found.` | The device role collections under a key without `admin`. `admin:read` does not open them |
| 7 | `400` | `Found no matching 'device' using this index. Check identifiers.` | An assignment for a device identifier that no device has, under a key with `pos:read` |
| 8 | `409` | `This terminal is currently in use by <POS terminal name>.` | `DELETE` of a payment terminal while a till has a payment in progress on it. Once the payment has ended the `DELETE` answers `200` |

Five things answer `200` and still go wrong:

- **A payment terminal without its method.** Under a key without `retail:read` the terminal of step 5 is stored with `"methods": []`. Read `methods` in the answer.
- **An assignment without its device and its node.** Under a key with `admin` and without `pos:read` and `supply-chains:read` the assignment of step 7 is stored with its `role` alone. Read `device` and `node` in the answer.
- **A `PATCH` of `prefixes` with one entry** replaces the whole list with that entry. Send every entry.
- **`prefixToRemove` beside a non-empty `prefixes`** stays in the scanner's body and is out of use.
- **A write under `pos:read`** stores nothing, and a `DELETE` under it answers `{"deletedCount": 0, "info": "Nothing happened"}`. See [gotcha 41](../../reference/common-gotchas.md#41-a-write-under-a-read-only-scope-is-a-silent-200).

---

## Related

- [POS Examples → Devices](pos.md#devices) — a device's members, `optOutOfPin`, and the device's own scanner, serial printer and scale
- [POS Examples → Scanners and the Read-Only Device Collections](pos.md#scanners-and-the-read-only-device-collections) — every scanner kind with its members and defaults, and [the two prefix members](pos.md#a-prefix-to-remove-from-every-scan)
- [POS Examples → Printers](pos.md#printers) and [Label Printers and Bluetooth Printers](pos.md#label-printers-and-bluetooth-printers) — every printer kind
- [POS Examples → Scales](pos.md#scales)
- [POS Examples → Payment Terminals](pos.md#payment-terminals) — `directUrl`, serial payment terminals and `DELETE`
- [POS Examples → Device Roles](pos.md#device-roles) — permissions, roles and assignments
- [POS Examples → POS Terminals](pos.md#pos-terminals) — a till's printers, templates and customer display, and [enrollment tokens](pos.md#enrollment-tokens) for a machine that claims its till on first boot
- [Build a Payment Integration → The Terminals an Integration Serves](payment-epi.md#the-terminals-an-integration-serves) — the stored terminals of an integration, by store
- [Provisioning Users and Access](../provisioning-users.md) — a user, its API keys and their scopes
- [Credentials → Scopes](../../reference/credentials.md#scope-names)
