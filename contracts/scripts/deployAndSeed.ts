
import { network } from "hardhat";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const { ethers, networkName } = await network.create();

async function main() {
  // 1. Verify local network
  if (networkName !== "localhost") {
    throw new Error("Use --network localhost");
  }

  const chainId = Number(
    (await ethers.provider.getNetwork()).chainId
  );

  if (chainId !== 31337) {
    throw new Error(`Unexpected chainId: ${chainId}`);
  }

  const [client, freelancer, arbiter] =
    await ethers.getSigners();

  if (!client || !freelancer || !arbiter) {
    throw new Error("Not enough test accounts");
  }

  console.log("Network:", networkName);
  console.log("Chain ID:", chainId);
  console.log("Client:", client.address);
  console.log("Freelancer:", freelancer.address);
  console.log("Arbiter:", arbiter.address);

  // 2. Deploy
  const escrow =
    await ethers.deployContract("FreelanceEscrow");

  await escrow.waitForDeployment();

  const address = await escrow.getAddress();

  if (
    (await ethers.provider.getCode(address)) === "0x"
  ) {
    throw new Error("Contract deployment failed");
  }

  console.log("Contract Address:", address);

  // 3. Helper: create a funded Agreement
  async function createAgreement(
    projectTitle: string,
    titles: string[],
    amounts: bigint[]
  ): Promise<bigint> {
    const total = amounts.reduce(
      (sum, amount) => sum + amount,
      0n
    );

    const tx = await escrow.connect(client).createAgreement(
      projectTitle,
      freelancer.address,
      arbiter.address,
      titles,
      amounts,
      { value: total }
    );

    const receipt = await tx.wait();

    if (!receipt || receipt.status !== 1) {
      throw new Error(`Failed to create ${projectTitle}`);
    }

    return await escrow.agreementCount();
  }

  // 4. Agreement A: COMPLETED
  const idA = await createAgreement(
    "Website Design",
    ["UI Design", "Frontend Development"],
    [
      ethers.parseEther("0.2"),
      ethers.parseEther("0.3")
    ]
  );

  for (const milestoneId of [0n, 1n]) {
    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(
          idA,
          milestoneId,
          `test-cid-website-${milestoneId}`
        )
    ).wait();

    await (
      await escrow.connect(client)
        .approveMilestone(idA, milestoneId)
    ).wait();
  }

  // 5. Agreement B: ACTIVE
  const idB = await createAgreement(
    "Mobile App",
    ["UI Design", "API Integration", "Testing"],
    [
      ethers.parseEther("0.1"),
      ethers.parseEther("0.2"),
      ethers.parseEther("0.3")
    ]
  );

  // First milestone: PAID
  await (
    await escrow.connect(freelancer)
      .submitMilestoneEvidence(
        idB, 0n, "test-cid-mobile-ui"
      )
  ).wait();

  await (
    await escrow.connect(client)
      .approveMilestone(idB, 0n)
  ).wait();

  // Second milestone: SUBMITTED
  await (
    await escrow.connect(freelancer)
      .submitMilestoneEvidence(
        idB, 1n, "test-cid-mobile-api"
      )
  ).wait();

  // Third milestone remains PENDING

  // 6. Agreement C: DISPUTED
  const idC = await createAgreement(
    "Brand Package",
    ["Logo Design"],
    [ethers.parseEther("0.4")]
  );

  await (
    await escrow.connect(freelancer)
      .submitMilestoneEvidence(
        idC, 0n, "test-cid-brand-logo"
      )
  ).wait();

  await (
    await escrow.connect(client)
      .raiseDispute(
        idC,
        0n,
        "Logo requires revision"
      )
  ).wait();

  // 7. Verify seeded data
  const [a, milestonesA] = await escrow.getAgreement(idA);
  const [b, milestonesB] = await escrow.getAgreement(idB);
  const [c, milestonesC] = await escrow.getAgreement(idC);

  if (
    a.state !== 2n ||
    b.state !== 0n ||
    c.state !== 1n
  ) {
    throw new Error("Invalid seeded Agreement states");
  }

  if (
    milestonesA.some((m) => m.state !== 2n) ||
    milestonesB[0].state !== 2n ||
    milestonesB[1].state !== 1n ||
    milestonesB[2].state !== 0n ||
    milestonesC[0].state !== 3n
  ) {
    throw new Error("Invalid seeded Milestone states");
  }

  const agreements = [a, b, c];

  const locked = agreements.reduce(
    (sum, agreement) =>
      sum +
      agreement.totalDeposited -
      agreement.totalReleased -
      agreement.totalRefunded,
    0n
  );

  const balance =
    await ethers.provider.getBalance(address);

  if (balance !== locked) {
    throw new Error("ETH accounting mismatch");
  }

  if ((await escrow.agreementCount()) !== 3n) {
    throw new Error("Expected exactly 3 Agreements");
  }

  // 8. Export verified network information
  const docsDir = path.resolve(
    process.cwd(),
    "..",
    "docs"
  );

  await mkdir(docsDir, { recursive: true });

  const deploymentTxHash =
    escrow.deploymentTransaction()?.hash ?? null;

  const contractInfo = {
    network: networkName,
    chainId,
    rpcUrl: "http://127.0.0.1:8545",
    address,
    abiVersion: "2.1",
    deploymentTxHash
  };

  const stateNames = [
    "ACTIVE", "DISPUTED", "COMPLETED", "CANCELLED"
  ];

  const milestoneStateNames = [
    "PENDING", "SUBMITTED", "PAID",
    "DISPUTED", "REFUNDED"
  ];

  const ids = [idA, idB, idC];
  const seedAgreements = [];

  for (const id of ids) {
    const [agreement, milestones] =
      await escrow.getAgreement(id);

    seedAgreements.push({
      id: Number(agreement.id),
      projectTitle: agreement.projectTitle,
      state: stateNames[Number(agreement.state)],
      totalDepositedWei:
        agreement.totalDeposited.toString(),
      totalReleasedWei:
        agreement.totalReleased.toString(),
      totalRefundedWei:
        agreement.totalRefunded.toString(),
      milestones: milestones.map((m, index) => ({
        id: index,
        title: m.title,
        amountWei: m.amount.toString(),
        state: milestoneStateNames[Number(m.state)],
        evidenceCID: m.evidenceCID,
        disputeReason: m.disputeReason
      }))
    });
  }

  const seedData = {
    chainId,
    contractAddress: address,
    accounts: {
      client: client.address,
      freelancer: freelancer.address,
      arbiter: arbiter.address
    },
    agreements: seedAgreements,
    accountedLockedWei: locked.toString()
  };

  await writeFile(
    path.join(docsDir, "contractAddress.json"),
    JSON.stringify(contractInfo, null, 2) + "\n",
    "utf8"
  );

  await writeFile(
    path.join(docsDir, "seed-data.json"),
    JSON.stringify(seedData, null, 2) + "\n",
    "utf8"
  );

  console.log("\n=== DEPLOYMENT SUCCESS ===");
  console.log("Address:", address);
  console.log("Chain ID:", chainId);
  console.log("Agreement Count: 3");
  console.log("Agreement A:", idA.toString(), "COMPLETED");
  console.log("Agreement B:", idB.toString(), "ACTIVE");
  console.log("Agreement C:", idC.toString(), "DISPUTED");
  console.log("Locked ETH:", ethers.formatEther(locked));
  console.log("Exported docs/contractAddress.json");
  console.log("Exported docs/seed-data.json");
}

await main();