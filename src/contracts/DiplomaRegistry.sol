// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title DiplomaRegistry
 * @author Trương Công Quảng Đại
 * @notice Hop dong thong minh xac thuc van bang (De tai DT28 - ATTT 31221010).
 *         Chi luu ma bam SHA-256 (bytes32), trang thai (NOT_FOUND / VALID / REVOKED),
 *         dia chi vi cap/thu hoi va moc thoi gian. Tuyet doi khong luu PII hay tep PDF goc.
 */
contract DiplomaRegistry {
    enum Status {
        NOT_FOUND,
        VALID,
        REVOKED
    }

    struct DiplomaRecord {
        Status status;
        address issuer;
        uint64 issuedAt;
        address revokedBy;
        uint64 revokedAt;
    }

    address public immutable owner;
    mapping(address => bool) private authorizedIssuers;
    mapping(bytes32 => DiplomaRecord) private records;

    error UnauthorizedOwner(address caller);
    error UnauthorizedIssuer(address caller);
    error InvalidHash();
    error InvalidAddress();
    error AlreadyIssued(bytes32 docHash);
    error DiplomaNotFound(bytes32 docHash);
    error AlreadyRevoked(bytes32 docHash);
    error IssuerAlreadyAuthorized(address issuer);
    error IssuerNotAuthorized(address issuer);
    error CannotRemoveOwner();

    event IssuerAdded(address indexed issuer, address indexed addedBy, uint64 timestamp);
    event IssuerRemoved(address indexed issuer, address indexed removedBy, uint64 timestamp);
    event DiplomaIssued(bytes32 indexed docHash, address indexed issuer, uint64 issuedAt);
    event DiplomaRevoked(bytes32 indexed docHash, address indexed revokedBy, uint64 revokedAt);

    modifier onlyOwner() {
        if (msg.sender != owner) {
            revert UnauthorizedOwner(msg.sender);
        }
        _;
    }

    modifier onlyIssuer() {
        if (!authorizedIssuers[msg.sender]) {
            revert UnauthorizedIssuer(msg.sender);
        }
        _;
    }

    constructor() {
        owner = msg.sender;
        authorizedIssuers[msg.sender] = true;
        emit IssuerAdded(msg.sender, msg.sender, uint64(block.timestamp));
    }

    /**
     * @notice Cap quyen cho dia chi vi nha truong/phong dao tao.
     */
    function addIssuer(address issuer) external onlyOwner {
        if (issuer == address(0)) {
            revert InvalidAddress();
        }
        if (authorizedIssuers[issuer]) {
            revert IssuerAlreadyAuthorized(issuer);
        }
        authorizedIssuers[issuer] = true;
        emit IssuerAdded(issuer, msg.sender, uint64(block.timestamp));
    }

    /**
     * @notice Thu hoi quyen cua mot dia chi vi da duoc uy quyen (khong the go owner).
     */
    function removeIssuer(address issuer) external onlyOwner {
        if (issuer == address(0)) {
            revert InvalidAddress();
        }
        if (issuer == owner) {
            revert CannotRemoveOwner();
        }
        if (!authorizedIssuers[issuer]) {
            revert IssuerNotAuthorized(issuer);
        }
        authorizedIssuers[issuer] = false;
        emit IssuerRemoved(issuer, msg.sender, uint64(block.timestamp));
    }

    /**
     * @notice Kiem tra mot dia chi vi co quyen cap/thu hoi van bang hay khong.
     */
    function isIssuer(address account) external view returns (bool) {
        return authorizedIssuers[account];
    }

    /**
     * @notice Cap van bang moi bang ma bam SHA-256 cua tep PDF -> trang thai VALID.
     */
    function issue(bytes32 docHash) external onlyIssuer {
        if (docHash == bytes32(0)) {
            revert InvalidHash();
        }
        if (records[docHash].status != Status.NOT_FOUND) {
            revert AlreadyIssued(docHash);
        }

        uint64 nowTs = uint64(block.timestamp);
        records[docHash] = DiplomaRecord({
            status: Status.VALID,
            issuer: msg.sender,
            issuedAt: nowTs,
            revokedBy: address(0),
            revokedAt: 0
        });

        emit DiplomaIssued(docHash, msg.sender, nowTs);
    }

    /**
     * @notice Thu hoi van bang dang hop le -> trang thai REVOKED.
     */
    function revoke(bytes32 docHash) external onlyIssuer {
        if (docHash == bytes32(0)) {
            revert InvalidHash();
        }

        DiplomaRecord storage rec = records[docHash];
        if (rec.status == Status.NOT_FOUND) {
            revert DiplomaNotFound(docHash);
        }
        if (rec.status == Status.REVOKED) {
            revert AlreadyRevoked(docHash);
        }

        uint64 nowTs = uint64(block.timestamp);
        rec.status = Status.REVOKED;
        rec.revokedBy = msg.sender;
        rec.revokedAt = nowTs;

        emit DiplomaRevoked(docHash, msg.sender, nowTs);
    }

    /**
     * @notice Tra cuu va xac thuc ma bam SHA-256 cua tep PDF (khong ton gas khi goi off-chain).
     */
    function verify(
        bytes32 docHash
    )
        external
        view
        returns (
            Status status,
            address issuer,
            uint64 issuedAt,
            address revokedBy,
            uint64 revokedAt
        )
    {
        DiplomaRecord storage rec = records[docHash];
        return (rec.status, rec.issuer, rec.issuedAt, rec.revokedBy, rec.revokedAt);
    }
}
