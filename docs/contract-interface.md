# FreelanceEscrow — Smart Contract Interface

**Version:** 2.1
**Stack:** Solidity ^0.8.24, Hardhat 3, Ethers v6, OpenZeppelin 5.x
**Member A:** Smart Contract, Testing, Deployment
**Member B:** Frontend, MetaMask, IPFS

## 1. Tổng quan và phân quyền

FreelanceEscrow là Smart Contract quản lý nhiều hợp đồng freelance (Agreement), ký quỹ ETH theo Milestone và xử lý tranh chấp.

| Role | Quyền |
|---|---|
| Client | Tạo Agreement, ký quỹ, duyệt, mở tranh chấp, hủy và hoàn tiền |
| Freelancer | Nộp/sửa CID, nhận ETH, mở tranh chấp |
| Arbiter | Phân xử tranh chấp |
| Visitor | Chỉ đọc dữ liệu |

Ba địa chỉ Client, Freelancer, Arbiter phải khác nhau và khác `address(0)`.

## 2. Enum, Struct và Storage

```solidity
enum ContractState {
    ACTIVE, DISPUTED, COMPLETED, CANCELLED
}

enum MilestoneState {
    PENDING, SUBMITTED, PAID, DISPUTED, REFUNDED
}

struct Milestone {
    string title;
    uint256 amount;
    string evidenceCID;
    string disputeReason;
    MilestoneState state;
}

struct Agreement {
    uint256 id;
    string projectTitle;
    address payable client;
    address payable freelancer;
    address arbiter;
    uint256 totalDeposited;
    uint256 totalReleased;
    uint256 totalRefunded;
    uint256 activeDisputeCount;
    ContractState state;
}

struct AgreementView {
    Agreement agreement;
    Milestone[] milestones;
}

uint256 public agreementCount;
mapping(uint256 => Agreement) public agreements;
mapping(uint256 => Milestone[]) private agreementMilestones;
```

**Quy ước ID:**
- Agreement ID bắt đầu từ 1, tăng tuần tự.
- Milestone ID bắt đầu từ 0 (chỉ số mảng).
- ID không hợp lệ phải revert Custom Error.
- Không thay đổi thứ tự Enum vì ảnh hưởng ABI/Frontend.

## 3. State Machine

### Agreement

| Chuyển trạng thái | Điều kiện |
|---|---|
| ACTIVE → DISPUTED | Có tranh chấp |
| DISPUTED → ACTIVE | Hết tranh chấp, chưa hoàn tất |
| ACTIVE/DISPUTED → COMPLETED | Tất cả Milestone PAID/REFUNDED |
| ACTIVE → CANCELLED | Client hủy hợp lệ |

### Milestone

| Chuyển trạng thái | Hành động |
|---|---|
| PENDING → SUBMITTED | Freelancer nộp CID |
| SUBMITTED → SUBMITTED | Freelancer sửa CID |
| SUBMITTED → PAID | Client duyệt và trả ETH |
| SUBMITTED → DISPUTED | Client/Freelancer mở tranh chấp |
| DISPUTED → PAID/REFUNDED | Arbiter phân xử |

**Quy tắc:**
- COMPLETED/CANCELLED và PAID/REFUNDED là các trạng thái kết thúc tương ứng.
- Khi một Milestone DISPUTED, các Milestone khác vẫn hoạt động.
- `approveMilestone` duyệt và giải ngân trong cùng transaction.
- Khi giải quyết tranh chấp, cập nhật `activeDisputeCount` và ContractState.

## 4. Smart Contract Functions (SC-01 → SC-07)

```solidity
// SC-01: Client tạo Agreement và ký quỹ ETH
function createAgreement(
    string calldata projectTitle,
    address payable freelancer,
    address arbiter,
    string[] calldata milestoneTitles,
    uint256[] calldata milestoneAmounts
) external payable returns (uint256 agreementId);

// SC-02: Freelancer nộp hoặc cập nhật CID
function submitMilestoneEvidence(
    uint256 agreementId,
    uint256 milestoneId,
    string calldata cid
) external;

// SC-03: Client duyệt và thanh toán
function approveMilestone(
    uint256 agreementId,
    uint256 milestoneId
) external;

// SC-04: Client/Freelancer mở tranh chấp
function raiseDispute(
    uint256 agreementId,
    uint256 milestoneId,
    string calldata reason
) external;

// SC-05: Arbiter phân xử
function resolveDispute(
    uint256 agreementId,
    uint256 milestoneId,
    bool releaseToFreelancer
) external;

// SC-06: Client hủy và hoàn tiền
function cancelAndRefund(
    uint256 agreementId
) external;

// SC-07: Đọc Agreement và Milestones
function getAgreement(
    uint256 agreementId
) external view returns (
    Agreement memory agreement,
    Milestone[] memory milestones
);

// SC-07: Đọc tất cả Agreement
function getAllAgreements()
    external view
    returns (AgreementView[] memory result);
```

### Quy tắc nghiệp vụ chính

- `createAgreement`: gửi đúng 100% tổng ETH của các Milestone trong `msg.value`; khởi tạo Agreement ACTIVE, Milestones PENDING.
- `submitMilestoneEvidence`: chỉ Freelancer, Milestone PENDING/SUBMITTED; CID mới thay thế CID cũ.
- `approveMilestone`: chỉ Client, Milestone SUBMITTED; trả đúng ETH, chuyển PAID.
- `raiseDispute`: chỉ Client/Freelancer, Milestone SUBMITTED; lưu reason, tăng `activeDisputeCount`.
- `resolveDispute`: chỉ Arbiter, Milestone DISPUTED; `true` trả 100% cho Freelancer (PAID), `false` hoàn 100% cho Client (REFUNDED).
- `cancelAndRefund`: chỉ Client, Agreement ACTIVE, tất cả Milestone PENDING, chưa giải ngân/hoàn tiền; hoàn toàn bộ ký quỹ và chuyển CANCELLED.
- `getAgreement/getAllAgreements`: chỉ đọc, không thay đổi state; getAll bao gồm cả Agreement đã kết thúc.

## 5. Events (SC-08)

```solidity
event EscrowCreated(
    uint256 indexed agreementId,
    address indexed client,
    address indexed freelancer,
    address arbiter,
    uint256 totalAmount
);

event Deposited(
    uint256 indexed agreementId,
    address indexed client,
    uint256 amount
);

event MilestoneSubmitted(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    string cid
);

event MilestoneApproved(
    uint256 indexed agreementId,
    uint256 indexed milestoneId
);

event PaymentReleased(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    address indexed freelancer,
    uint256 amount
);

event DisputeRaised(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    address indexed raisedBy,
    string reason
);

event DisputeResolved(
    uint256 indexed agreementId,
    uint256 indexed milestoneId,
    address indexed winner,
    uint256 amount
);

event RefundClaimed(
    uint256 indexed agreementId,
    address indexed client,
    uint256 amount
);
```

## 6. Custom Errors (SC-08)

```solidity
error AgreementNotFound(uint256 agreementId);
error MilestoneNotFound(uint256 agreementId, uint256 milestoneId);
error NotClient(address caller);
error NotFreelancer(address caller);
error NotArbiter(address caller);
error NotParticipant(address caller);
error InvalidAddress();
error DuplicateRoles();
error InvalidMilestoneCount();
error InvalidMilestoneAmount(uint256 milestoneId);
error DepositMismatch(uint256 expected, uint256 received);
error EmptyText();
error TextTooLong();
error InvalidAgreementState();
error InvalidMilestoneState();
error CancellationNotAllowed();
error TransferFailed();
error DirectETHNotAccepted();
```

## 7. Validation và Security

**Giới hạn dữ liệu:**

| Field | Giới hạn |
|---|---|
| Milestones/Agreement | 1–20 |
| projectTitle | 1–120 bytes UTF-8 |
| Milestone title | 1–100 bytes UTF-8 |
| evidenceCID | 1–128 bytes UTF-8 |
| disputeReason | 1–500 bytes UTF-8 |
| Milestone amount | > 0 wei |

**Bảo mật:**

- Kiểm tra role, ID, trạng thái trước khi thay đổi dữ liệu.
- Sử dụng Checks-Effects-Interactions (CEI).
- `approveMilestone`, `resolveDispute`, `cancelAndRefund` sử dụng `nonReentrant`.
- Chống double-payment và over-release.
- Chuyển ETH thất bại phải revert toàn bộ transaction.
- Từ chối ETH gửi trực tiếp thông thường qua `receive/fallback`; lưu ý forced ETH.

**Kế toán ETH:**

```text
locked = totalDeposited - totalReleased - totalRefunded

totalReleased + totalRefunded <= totalDeposited

sumReleased + sumRefunded + accountedLocked
    = sumDeposited
```

Số dư thực tế của Smart Contract có thể lớn hơn `accountedLocked` khi có forced ETH.

## 8. Frontend Integration

**Local network:**
- RPC: `http://127.0.0.1:8545`
- Chain ID dự kiến: `31337` (xác minh khi chạy node)

**Quy ước:**
- Dùng `bigint` cho `uint256` và wei.
- Lấy Agreement ID từ Event `EscrowCreated` trong transaction receipt.
- Dùng `getAgreement` cho Agreement Detail.
- Dùng `getAllAgreements` cho Dashboard.
- Dùng Events cho lịch sử giao dịch.
- Decode Custom Errors khi giao dịch revert.
- Không đổi ABI/interface khi chưa thống nhất với Member B.

**File ABI/address bàn giao sau khi biên dịch và deploy:**

```text
frontend/src/data/
├── escrowAbi.json
└── contractAddress.json
```

## 9. Testing và bàn giao

**Testing:**
- Unit Tests: tối thiểu 10, mục tiêu ≥25 cases.
- Solidity Fuzz: 256 runs khi phát triển, ≥1.000 runs khi nghiệm thu.
- Invariant Tests: bảo toàn tiền, không chi vượt, terminal state, monotonic totals, no double-settlement.

**Mốc bàn giao Member B:**

| Bước | Nội dung |
|---|---|
| 3 | Interface specification |
| 4 | ABI sơ bộ sau compile |
| 14 | ABI ổn định + kết quả test |
| 15 | Contract address + chainId + dữ liệu seed |
| 16–17 | Tích hợp và E2E |

---

**Ghi chú:** Tài liệu này mô tả thiết kế Smart Contract, không phải mã Solidity có thể biên dịch trực tiếp. Logic sẽ được triển khai trong `FreelanceEscrow.sol` từ Bước 4.