// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/// @title VehicleHistory
/// @notice Tamper-proof vehicle registry with role-based access:
///         Admin manages Dealers & Mechanics. Dealers register vehicles.
///         Mechanics log service/accident records. Anyone can read (Buyer module).
contract VehicleHistory {

    address public admin;

    mapping(address => bool) public authorizedDealers;
    mapping(address => bool) public authorizedMechanics;

    struct ServiceRecord {
        string description;
        uint256 date;
        string garageName;
        address addedBy;
    }

    struct AccidentRecord {
        string description;
        uint256 date;
        string severity;
        address addedBy;
    }

    struct Vehicle {
        string vehicleId;
        address currentOwner;
        string make;
        string model;
        uint256 year;
        bool exists;
    }

    mapping(string => Vehicle) private vehicles;
    mapping(string => ServiceRecord[]) private serviceRecords;
    mapping(string => AccidentRecord[]) private accidentRecords;
    mapping(string => address[]) private ownershipHistory;

    // Tracks whether a wallet address currently owns ANY vehicle (via transfer).
    // Used to enforce "one address can own only one vehicle at a time" on transfers.
    mapping(address => bool) public ownsAVehicle;

    event VehicleRegistered(string vehicleId, address owner, address registeredBy);
    event ServiceAdded(string vehicleId, string description, uint256 date, address mechanic);
    event AccidentAdded(string vehicleId, string description, uint256 date, address mechanic);
    event OwnershipTransferred(string vehicleId, address from, address to);
    event DealerAuthorized(address dealer);
    event DealerRevoked(address dealer);
    event MechanicAuthorized(address mechanic);
    event MechanicRevoked(address mechanic);

    modifier onlyAdmin() {
        require(msg.sender == admin, "Only admin can perform this action");
        _;
    }

    modifier onlyDealerOrAdmin() {
        require(
            msg.sender == admin || authorizedDealers[msg.sender],
            "Only an authorized dealer or admin can register vehicles"
        );
        _;
    }

    modifier onlyMechanicOrAdmin() {
        require(
            msg.sender == admin || authorizedMechanics[msg.sender],
            "Only an authorized mechanic or admin can add this record"
        );
        _;
    }

    modifier onlyVehicleOwner(string memory _vehicleId) {
        require(vehicles[_vehicleId].exists, "Vehicle does not exist");
        require(vehicles[_vehicleId].currentOwner == msg.sender, "Not the current owner");
        _;
    }

    constructor() {
        admin = msg.sender;
        // Note: admin can still register vehicles / add service & accident records
        // regardless of these mappings, because the modifiers below check
        // "msg.sender == admin" separately. We do NOT mark admin as a dealer/mechanic
        // here, so role checks (isDealer/isMechanic) stay accurate — admin shows
        // as "Admin" only, unless explicitly authorized as a dealer/mechanic too.
    }

    // ===== Admin Module =====

    function addDealer(address _dealer) public onlyAdmin {
        require(!authorizedDealers[_dealer], "Address is already an authorized dealer");
        require(!authorizedMechanics[_dealer], "Address is already a mechanic — cannot also be a dealer");
        authorizedDealers[_dealer] = true;
        emit DealerAuthorized(_dealer);
    }

    function removeDealer(address _dealer) public onlyAdmin {
        require(authorizedDealers[_dealer], "Address is not currently an authorized dealer");
        authorizedDealers[_dealer] = false;
        emit DealerRevoked(_dealer);
    }

    function addMechanic(address _mechanic) public onlyAdmin {
        require(!authorizedMechanics[_mechanic], "Address is already an authorized mechanic");
        require(!authorizedDealers[_mechanic], "Address is already a dealer — cannot also be a mechanic");
        authorizedMechanics[_mechanic] = true;
        emit MechanicAuthorized(_mechanic);
    }

    function removeMechanic(address _mechanic) public onlyAdmin {
        require(authorizedMechanics[_mechanic], "Address is not currently an authorized mechanic");
        authorizedMechanics[_mechanic] = false;
        emit MechanicRevoked(_mechanic);
    }

    // ===== Vehicle Registration Module (Dealer/Admin) =====

    function addVehicle(
        string memory _vehicleId,
        string memory _make,
        string memory _model,
        uint256 _year
    ) public onlyDealerOrAdmin {
        require(!vehicles[_vehicleId].exists, "Vehicle already registered");

        vehicles[_vehicleId] = Vehicle({
            vehicleId: _vehicleId,
            currentOwner: msg.sender,
            make: _make,
            model: _model,
            year: _year,
            exists: true
        });

        ownershipHistory[_vehicleId].push(msg.sender);

        emit VehicleRegistered(_vehicleId, msg.sender, msg.sender);
    }

    // ===== Service & Repair Module (Mechanic/Admin) =====

    function addServiceRecord(
        string memory _vehicleId,
        string memory _description,
        string memory _garageName
    ) public onlyMechanicOrAdmin {
        require(vehicles[_vehicleId].exists, "Vehicle does not exist");

        serviceRecords[_vehicleId].push(ServiceRecord({
            description: _description,
            date: block.timestamp,
            garageName: _garageName,
            addedBy: msg.sender
        }));

        emit ServiceAdded(_vehicleId, _description, block.timestamp, msg.sender);
    }

    // ===== Accident History Module (Mechanic/Admin) =====

    function addAccidentRecord(
        string memory _vehicleId,
        string memory _description,
        string memory _severity
    ) public onlyMechanicOrAdmin {
        require(vehicles[_vehicleId].exists, "Vehicle does not exist");

        accidentRecords[_vehicleId].push(AccidentRecord({
            description: _description,
            date: block.timestamp,
            severity: _severity,
            addedBy: msg.sender
        }));

        emit AccidentAdded(_vehicleId, _description, block.timestamp, msg.sender);
    }

    // ===== Ownership Transfer Module =====

    function transferOwnership(string memory _vehicleId, address _newOwner) public onlyVehicleOwner(_vehicleId) {
        require(_newOwner != address(0), "Invalid new owner address");
        require(_newOwner != vehicles[_vehicleId].currentOwner, "This address is already the current owner");
        require(!ownsAVehicle[_newOwner], "This address already owns a different vehicle");

        address previousOwner = vehicles[_vehicleId].currentOwner;
        vehicles[_vehicleId].currentOwner = _newOwner;
        ownershipHistory[_vehicleId].push(_newOwner);

        ownsAVehicle[previousOwner] = false;
        ownsAVehicle[_newOwner] = true;

        emit OwnershipTransferred(_vehicleId, previousOwner, _newOwner);
    }

    // ===== Buyer / Customer Module (read-only, open to everyone) =====

    function getVehicle(string memory _vehicleId) public view returns (
        string memory vehicleId,
        address currentOwner,
        string memory make,
        string memory model,
        uint256 year
    ) {
        require(vehicles[_vehicleId].exists, "Vehicle does not exist");
        Vehicle memory v = vehicles[_vehicleId];
        return (v.vehicleId, v.currentOwner, v.make, v.model, v.year);
    }

    function getServiceRecords(string memory _vehicleId) public view returns (ServiceRecord[] memory) {
        return serviceRecords[_vehicleId];
    }

    function getAccidentRecords(string memory _vehicleId) public view returns (AccidentRecord[] memory) {
        return accidentRecords[_vehicleId];
    }

    function getOwnershipHistory(string memory _vehicleId) public view returns (address[] memory) {
        return ownershipHistory[_vehicleId];
    }

    function isDealer(address _addr) public view returns (bool) {
        return authorizedDealers[_addr];
    }

    function isMechanic(address _addr) public view returns (bool) {
        return authorizedMechanics[_addr];
    }
}
