const express = require("express");
const router = express.Router();
const { contract, wallet } = require("../blockchain");
const db = require("../db");

// ===== Admin Module =====

router.post("/admin/dealer", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address) return res.status(400).json({ error: "address is required" });
    const tx = await contract.addDealer(address);
    await tx.wait();
    res.json({ message: "Dealer authorized", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

router.delete("/admin/dealer", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address) return res.status(400).json({ error: "address is required" });
    const tx = await contract.removeDealer(address);
    await tx.wait();

    try {
      await db.query("DELETE FROM users WHERE wallet_address = ?", [address]);
    } catch (dbErr) { /* MySQL not set up — that's fine, the blockchain removal already succeeded */ }

    res.json({ message: "Dealer revoked", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

router.post("/admin/mechanic", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address) return res.status(400).json({ error: "address is required" });
    const tx = await contract.addMechanic(address);
    await tx.wait();
    res.json({ message: "Mechanic authorized", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

router.delete("/admin/mechanic", async (req, res) => {
  try {
    const { address } = req.body;
    if (!address) return res.status(400).json({ error: "address is required" });
    const tx = await contract.removeMechanic(address);
    await tx.wait();

    try {
      await db.query("DELETE FROM users WHERE wallet_address = ?", [address]);
    } catch (dbErr) { /* MySQL not set up — that's fine, the blockchain removal already succeeded */ }

    res.json({ message: "Mechanic revoked", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

router.get("/admin/role/:address", async (req, res) => {
  try {
    const address = req.params.address;
    const admin = await contract.admin();
    const isDealer = await contract.isDealer(address);
    const isMechanic = await contract.isMechanic(address);
    res.json({
      address,
      isAdmin: address.toLowerCase() === admin.toLowerCase(),
      isDealer,
      isMechanic
    });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

router.post("/admin/user", async (req, res) => {
  try {
    const { walletAddress, name, roleLabel, contact } = req.body;
    if (!walletAddress) return res.status(400).json({ error: "walletAddress is required" });

    if (contact && contact.trim()) {
      const [existing] = await db.query(
        "SELECT wallet_address FROM users WHERE contact = ? AND wallet_address != ?",
        [contact.trim(), walletAddress]
      );
      if (existing.length > 0) {
        return res.status(400).json({ error: "This contact number/email is already registered to another user" });
      }
    }

    await db.query(
      `INSERT INTO users (wallet_address, name, role_label, contact)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), role_label = VALUES(role_label), contact = VALUES(contact)`,
      [walletAddress, name || null, roleLabel || null, contact || null]
    );
    res.json({ message: "User details saved" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/admin/users", async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT wallet_address, name, role_label, contact FROM users ORDER BY created_at DESC"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/admin/user -> remove a user's entry from the database (called after revoking on-chain)
router.delete("/admin/user", async (req, res) => {
  try {
    const { walletAddress } = req.body;
    if (!walletAddress) return res.status(400).json({ error: "walletAddress is required" });
    await db.query("DELETE FROM users WHERE wallet_address = ?", [walletAddress]);
    res.json({ message: "User removed from database" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/stats -> dashboard totals (from MySQL). Returns nulls if DB isn't set up.
router.get("/stats", async (req, res) => {
  try {
    const [[vehicleRow]] = await db.query("SELECT COUNT(*) AS count FROM vehicle_meta");
    const [[dealerRow]] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role_label = 'dealer'");
    const [[mechanicRow]] = await db.query("SELECT COUNT(*) AS count FROM users WHERE role_label = 'mechanic'");
    const [[serviceRow]] = await db.query("SELECT COUNT(*) AS count FROM service_records");
    const [[accidentRow]] = await db.query("SELECT COUNT(*) AS count FROM accident_records");
    const [[transferRow]] = await db.query("SELECT COUNT(*) AS count FROM ownership_transfers");

    res.json({
      totalVehicles: vehicleRow.count,
      totalDealers: dealerRow.count,
      totalMechanics: mechanicRow.count,
      totalServiceRecords: serviceRow.count,
      totalAccidentRecords: accidentRow.count,
      totalTransfers: transferRow.count
    });
  } catch (err) {
    // MySQL not set up — return nulls so the frontend can hide the dashboard quietly
    res.json({
      totalVehicles: null,
      totalDealers: null,
      totalMechanics: null,
      totalServiceRecords: null,
      totalAccidentRecords: null,
      totalTransfers: null
    });
  }
});

// ===== Database Module (MySQL) — extra, non tamper-sensitive info =====

router.post("/vehicle-meta", async (req, res) => {
  try {
    const { vehicleId, color, photoUrl, notes } = req.body;
    if (!vehicleId) return res.status(400).json({ error: "vehicleId is required" });
    await db.query(
      `INSERT INTO vehicle_meta (vehicle_id, color, photo_url, notes)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE color = VALUES(color), photo_url = VALUES(photo_url), notes = VALUES(notes)`,
      [vehicleId, color || null, photoUrl || null, notes || null]
    );
    res.json({ message: "Vehicle details saved to database" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/vehicle-meta/:id", async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT vehicle_id, color, photo_url, notes FROM vehicle_meta WHERE vehicle_id = ?",
      [req.params.id]
    );
    res.json(rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== Vehicle Registration Module (Dealer/Admin) =====

router.post("/vehicle", async (req, res) => {
  try {
    const { vehicleId, make, model, year } = req.body;
    if (!vehicleId || !make || !model || !year) {
      return res.status(400).json({ error: "vehicleId, make, model, year are required" });
    }

    const tx = await contract.addVehicle(vehicleId, make, model, year);
    await tx.wait();

    try {
      await db.query(
        `INSERT INTO vehicle_meta (vehicle_id, make, model, year, tx_hash)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE make = VALUES(make), model = VALUES(model), year = VALUES(year), tx_hash = VALUES(tx_hash)`,
        [vehicleId, make, model, year, tx.hash]
      );
    } catch (dbErr) { /* MySQL not set up — blockchain part already succeeded */ }

    res.json({ message: "Vehicle registered", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

// ===== Service & Repair Module (Mechanic/Admin) =====

router.post("/service-record", async (req, res) => {
  try {
    const { vehicleId, description, garageName } = req.body;
    if (!vehicleId || !description || !garageName) {
      return res.status(400).json({ error: "vehicleId, description, garageName are required" });
    }

    const tx = await contract.addServiceRecord(vehicleId, description, garageName);
    await tx.wait();

    try {
      await db.query(
        `INSERT INTO service_records (vehicle_id, description, garage_name, added_by, tx_hash)
         VALUES (?, ?, ?, ?, ?)`,
        [vehicleId, description, garageName, wallet.address, tx.hash]
      );
    } catch (dbErr) { /* MySQL not set up */ }

    res.json({ message: "Service record added", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

// ===== Accident History Module (Mechanic/Admin) =====

router.post("/accident", async (req, res) => {
  try {
    const { vehicleId, description, severity } = req.body;
    if (!vehicleId || !description || !severity) {
      return res.status(400).json({ error: "vehicleId, description, severity are required" });
    }

    const tx = await contract.addAccidentRecord(vehicleId, description, severity);
    await tx.wait();

    try {
      await db.query(
        `INSERT INTO accident_records (vehicle_id, description, severity, added_by, tx_hash)
         VALUES (?, ?, ?, ?, ?)`,
        [vehicleId, description, severity, wallet.address, tx.hash]
      );
    } catch (dbErr) { /* MySQL not set up */ }

    res.json({ message: "Accident record added", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

// ===== Ownership Transfer Module =====

router.post("/transfer-ownership", async (req, res) => {
  try {
    const { vehicleId, newOwner } = req.body;
    if (!vehicleId || !newOwner) {
      return res.status(400).json({ error: "vehicleId and newOwner are required" });
    }

    const tx = await contract.transferOwnership(vehicleId, newOwner);
    await tx.wait();

    try {
      await db.query(
        `INSERT INTO ownership_transfers (vehicle_id, from_address, to_address, tx_hash)
         VALUES (?, ?, ?, ?)`,
        [vehicleId, wallet.address, newOwner, tx.hash]
      );
    } catch (dbErr) { /* MySQL not set up */ }

    res.json({ message: "Ownership transferred", txHash: tx.hash });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

// ===== Buyer / Customer Module =====

router.get("/vehicle/:id/history", async (req, res) => {
  try {
    const vehicleId = req.params.id;

    const vehicle = await contract.getVehicle(vehicleId);
    const serviceRecords = await contract.getServiceRecords(vehicleId);
    const accidentRecords = await contract.getAccidentRecords(vehicleId);
    const ownershipHistory = await contract.getOwnershipHistory(vehicleId);

    let meta = null;
    try {
      const [rows] = await db.query(
        "SELECT color, photo_url, notes FROM vehicle_meta WHERE vehicle_id = ?",
        [vehicleId]
      );
      meta = rows[0] || null;
    } catch (dbErr) { meta = null; }

    let transferRecords = [];
    try {
      const [rows] = await db.query(
        "SELECT from_address, to_address, tx_hash, created_at FROM ownership_transfers WHERE vehicle_id = ? ORDER BY created_at ASC",
        [vehicleId]
      );
      transferRecords = rows.map(r => ({
        from: r.from_address,
        to: r.to_address,
        date: new Date(r.created_at).toISOString(),
        txHash: r.tx_hash
      }));
    } catch (dbErr) { transferRecords = []; }

    res.json({
      vehicle: {
        vehicleId: vehicle[0],
        currentOwner: vehicle[1],
        make: vehicle[2],
        model: vehicle[3],
        year: vehicle[4].toString()
      },
      meta,
      serviceRecords: serviceRecords.map(r => ({
        description: r.description,
        date: new Date(Number(r.date) * 1000).toISOString(),
        garageName: r.garageName,
        addedBy: r.addedBy
      })),
      accidentRecords: accidentRecords.map(r => ({
        description: r.description,
        date: new Date(Number(r.date) * 1000).toISOString(),
        severity: r.severity,
        addedBy: r.addedBy
      })),
      ownershipHistory,
      transferRecords
    });
  } catch (err) {
    res.status(500).json({ error: err.reason || err.message });
  }
});

module.exports = router;
